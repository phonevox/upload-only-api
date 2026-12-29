import { registerUserSchema, loginUserSchema, updateUserSchema, deleteUserSchema, appearanceSchema } from "../../schemas/v1/user.schema.js";
import { generateHash, comparePassword } from "../../utils/bcrypt/index.js";
import { tokenify, verifyToken } from "../../utils/jwt/index.js";
import { prisma } from "../../prisma/client.js";
import { publishEvent } from "../../utils/events/index.js";
import { auditReq, diff } from "../../services/v1/audit/request.js";
import { aegisOnly } from "../../services/v1/aegis/index.js";
import { Prisma } from "../../generated/prisma/index.js";
import { PRESETS, canManage, effectivePermissions, exceedsOwn, isCustom, storedPermissions } from "../../services/v1/permissions/index.js";

const NO_GRANT = { error: "Você não pode conceder permissões que não tem." };
const NO_TARGET = { error: "Essa conta tem permissões que você não tem; só um superadmin mexe nela." };
const NO_SELF = { error: "Você não muda as próprias permissões nem o próprio papel." };
const BY_AEGIS = { error: "As contas e permissões são administradas no Aegis." };
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** canManage; só Aegis: a conta não guarda o poder real da pessoa, então só superadmin mexe na dos outros. */
const manages = (actor, target) => aegisOnly() && target.aegisSub
    ? target.id === actor.id || actor.role === 'superadmin'
    : canManage(actor, target);
/** null no banco (Json?) precisa do marcador do Prisma. */
const toDb = (stored) => (stored === null ? Prisma.DbNull : stored);
/** Pessoa como a API mostra: permissões efetivas e se foge do preset; nunca a lista crua. */
const withAccess = ({ permissions, aegisSub, ...u }) => ({ ...u, aegis: !!aegisSub, permissions: effectivePermissions({ ...u, permissions }), custom: isCustom({ ...u, permissions }) });

// A conta root (criada pelo seed) é a chave de recuperação: ninguém apaga, ninguém tira o papel, só ela se edita.
const ROOT_USERNAME = "root";
const ROOT_PROTECTED = { error: "A conta root é protegida: não pode ser apagada nem perder o papel, e só ela mesma se edita." };
const SELF_DELETE = { error: "Você não pode apagar a própria conta." };
const SELF_DISABLE = { error: "Você não pode desativar a própria conta." };
const DISABLED = { error: "Esta conta está desativada." };

// só superadmin cria, promove, edita ou remove superadmin
const forbidsSuperadmin = (actor, ...roles) => actor.role !== 'superadmin' && roles.includes('superadmin');
const SUPERADMIN_ONLY = { error: "Only a superadmin can manage superadmin users." };

export async function registerUser(req, res) {
    if (aegisOnly()) return res.status(403).send(BY_AEGIS);
    let validatedData;

    try {
        validatedData = registerUserSchema.parse(req.body);
    } catch (err) {
        const formatted = err.format();
        return res.status(400).send({ error: formatted });
    }

    req.logger.debug('validatedData ' + JSON.stringify(validatedData));

    const username = validatedData.username;
    const password = validatedData.password;
    const root_path = validatedData.root_path;
    const description = validatedData.description ?? null;
    const email = validatedData.email ?? null;
    const role = validatedData.role ?? 'user';

    if (forbidsSuperadmin(req.user, role)) {
        auditReq(req, 'user.create', { target: username, ok: false, details: { reason: 'forbidden_superadmin', role } });
        return res.status(403).send(SUPERADMIN_ONLY);
    }

    // ninguém concede o que não tem (lista explícita, ou o preset do papel escolhido)
    const requested = validatedData.permissions ?? PRESETS[role] ?? [];
    const over = exceedsOwn(req.user, requested);
    if (over.length) {
        auditReq(req, 'user.create', { target: username, ok: false, details: { reason: 'grant_exceeds_own', permissions: over } });
        return res.status(403).send(NO_GRANT);
    }
    const stored = validatedData.permissions !== undefined ? storedPermissions(validatedData.permissions, role) : null;

    if (await prisma.user.findUnique({ where: { username } })) {
        auditReq(req, 'user.create', { target: username, ok: false, details: { reason: 'already_exists' } });
        return res.status(409).send({ error: "User already exists" });
    }

    if (email) {
        const existingUser = await prisma.user.findUnique({ where: { email } });
        if (existingUser) {
            auditReq(req, 'user.create', { target: username, ok: false, details: { reason: 'email_in_use' } });
            return res.status(409).send({ error: "User already exists" });
        }
    }

    const hashedPassword = await generateHash(password);
    const token = await tokenify({ username, role });

    const user = await prisma.user.create({
        data: {
            username,
            email,
            password: hashedPassword,
            role,
            root_path: root_path,
            description,
            token,
            ...(stored !== null && { permissions: stored }),
        }
    });

    req.logger.trace("Root path is: " + user.root_path);

    publishEvent("user.registered", { username: user.username, role: user.role });
    auditReq(req, 'user.create', { target: user.username, details: { role: user.role, email: user.email, root_path: user.root_path, permissions: effectivePermissions(user) } });

    return res.status(201).send({
        username: user.username,
        role: user.role,
    });
}


export async function loginUser(req, res) {
    if (aegisOnly()) return res.status(403).send({ error: "O login por usuário e senha está desligado. Centrais usam o token da central." });
    let validatedData;

    try {
        validatedData = loginUserSchema.parse(req.body);
    } catch (err) {
        const formatted = err.format();
        return res.status(400).send({ error: formatted });
    }

    const { username, password } = validatedData;

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
        // ator nulo: o que veio no campo pode ser a senha digitada no lugar errado
        auditReq(req, 'auth.login', { actor: null, ok: false, details: { reason: 'invalid_credentials' } });
        return res.status(401).send({ error: "Invalid credentials" });
    }

    const isValidPassword = await comparePassword(password, user.password);
    if (!isValidPassword) {
        auditReq(req, 'auth.login', { actor: username, ok: false, details: { reason: 'invalid_credentials' } });
        return res.status(401).send({ error: "Invalid credentials" });
    }
    if (user.disabledAt) {
        auditReq(req, 'auth.login', { actor: username, ok: false, details: { reason: 'disabled' } });
        return res.status(403).send(DISABLED);
    }

    const token = await tokenify({ username, role: user.role });

    await prisma.user.update({
        where: { username },
        data: { token }
    });

    publishEvent("user.login", { username, role: user.role });
    auditReq(req, 'auth.login', { actor: username, details: { role: user.role } });

    return res.status(200).send({
        token: token
    });
}


export async function updateUser(req, res) {
    let validatedData;
    try {
        validatedData = updateUserSchema.parse({ username: req.params.username, ...req.body });
    } catch (err) {
        const formatted = err.format();
        delete formatted._errors;
        return res.status(400).send({ error: formatted });
    }

    const { username, password, email, role, root_path, permissions, description } = validatedData;

    // só Aegis: aqui só mudam a pasta e a nota
    if (aegisOnly() && [password, email, role, permissions].some((v) => v !== undefined)) return res.status(403).send(BY_AEGIS);

    if (username !== req.params.username) {
        return res.status(400).send({ error: "Username cannot be changed." });
    }

    const existingUser = await prisma.user.findUnique({ where: { username } });
    if (!existingUser) {
        return res.status(404).send({ error: "User not found." });
    }
    if (username === ROOT_USERNAME && (req.user.username !== ROOT_USERNAME || (role !== undefined && role !== existingUser.role))) {
        auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'protected_root' } });
        return res.status(403).send(ROOT_PROTECTED);
    }
    if (forbidsSuperadmin(req.user, existingUser.role, role)) {
        auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'forbidden_superadmin' } });
        return res.status(403).send(SUPERADMIN_ONLY);
    }
    if (!manages(req.user, existingUser)) {
        auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'forbidden_target' } });
        return res.status(403).send(NO_TARGET);
    }
    const nextRole = role ?? existingUser.role;
    // mudar só o papel volta a seguir o preset; mandar a lista grava a lista
    const nextStored = permissions !== undefined ? storedPermissions(permissions, nextRole)
        : nextRole !== existingUser.role ? null : existingUser.permissions ?? null;
    const before = effectivePermissions(existingUser);
    const after = effectivePermissions({ role: nextRole, permissions: nextStored });
    if (username === req.user.username && (nextRole !== existingUser.role || !sameSet(before, after))) {
        auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'self_permissions' } });
        return res.status(403).send(NO_SELF);
    }
    const granted = exceedsOwn(req.user, after.filter((p) => !before.includes(p)));
    if (granted.length) {
        auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'grant_exceeds_own', permissions: granted } });
        return res.status(403).send(NO_GRANT);
    }
    if (email) {
        const owner = await prisma.user.findUnique({ where: { email } });
        if (owner && owner.username !== username) {
            auditReq(req, 'user.update', { target: username, ok: false, details: { reason: 'email_in_use' } });
            return res.status(409).send({ error: "Email already in use" });
        }
    }

    const updateData = {};
    if (email !== undefined) updateData.email = email;
    if (role !== undefined) updateData.role = role;
    if (root_path !== undefined) updateData.root_path = root_path;
    if (description !== undefined) updateData.description = description;
    if (password !== undefined) updateData.password = await generateHash(password);

    if (permissions !== undefined || nextRole !== existingUser.role) updateData.permissions = toDb(nextStored);
    const { permissions: _raw, ...plain } = updateData;
    const changes = diff(existingUser, plain); // antes do update: "from" é o valor de agora
    if (!sameSet(before, after)) changes.permissions = { from: before, to: after };
    const updatedUser = await prisma.user.update({
        where: { username },
        data: updateData,
    });
    auditReq(req, 'user.update', { target: username, details: { changes } });

    return res.status(200).send({
        id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.role,
        root_path: updatedUser.root_path,
        description: updatedUser.description ?? null,
    });
}


export async function deleteUser(req, res) {
    let validatedData;
    try {
        validatedData = deleteUserSchema.parse({ username: req.params.username });
    } catch (err) {
        const formatted = err.format();
        delete formatted._errors;
        return res.status(400).send({ error: formatted });
    }

    const { username } = validatedData;

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
        return res.status(200).send({ message: "User does not exist." });
    }
    if (username === ROOT_USERNAME) {
        auditReq(req, 'user.delete', { target: username, ok: false, details: { reason: 'protected_root' } });
        return res.status(403).send(ROOT_PROTECTED);
    }
    if (username === req.user.username) {
        auditReq(req, 'user.delete', { target: username, ok: false, details: { reason: 'self_delete' } });
        return res.status(403).send(SELF_DELETE);
    }
    if (!manages(req.user, user)) {
        auditReq(req, 'user.delete', { target: username, ok: false, details: { reason: 'forbidden_target' } });
        return res.status(403).send(user.role === 'superadmin' ? SUPERADMIN_ONLY : NO_TARGET);
    }
    if (forbidsSuperadmin(req.user, user.role)) {
        auditReq(req, 'user.delete', { target: username, ok: false, details: { reason: 'forbidden_superadmin' } });
        return res.status(403).send(SUPERADMIN_ONLY);
    }

    await prisma.user.delete({ where: { username } });
    auditReq(req, 'user.delete', { target: username, details: { role: user.role } });

    req.logger.warn(`User '${username}' deleted by user ${req.user.username} (${req.user.role})");`);    

    return res.status(204).send({ message: "User deleted successfully." });
}

/**
 * Desativa ou reativa uma pessoa. Desativada: não entra no painel, o token de API é recusado
 * e as sessões abertas caem na hora. Reativar devolve o acesso com o mesmo token (a central volta sozinha).
 */
async function setDisabled(req, res, disabled) {
    const action = disabled ? 'user.disable' : 'user.enable';
    const username = req.params.username;
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) return res.status(404).send({ error: "User not found." });
    if (username === ROOT_USERNAME) {
        auditReq(req, action, { target: username, ok: false, details: { reason: 'protected_root' } });
        return res.status(403).send(ROOT_PROTECTED);
    }
    if (username === req.user.username) {
        auditReq(req, action, { target: username, ok: false, details: { reason: 'self' } });
        return res.status(403).send(SELF_DISABLE);
    }
    if (!manages(req.user, user) || forbidsSuperadmin(req.user, user.role)) {
        auditReq(req, action, { target: username, ok: false, details: { reason: 'forbidden_target' } });
        return res.status(403).send(user.role === 'superadmin' ? SUPERADMIN_ONLY : NO_TARGET);
    }
    const updated = await prisma.user.update({ where: { username }, data: { disabledAt: disabled ? new Date() : null } });
    if (disabled) await prisma.panelSession.deleteMany({ where: { userId: user.id } });
    auditReq(req, action, { target: username });
    return res.send({ username, disabledAt: updated.disabledAt ?? null });
}

export const disableUser = (req, res) => setDisabled(req, res, true);
export const enableUser = (req, res) => setDisabled(req, res, false);

export async function listUsers(req, res) {
    req.logger.debug(`User ${req.user.username} (${req.user.role}) is requesting list of users`);
    const users = await prisma.user.findMany({
        select: {
            id: true,
            username: true,
            email: true,
            role: true,
            root_path: true,
            permissions: true,
            description: true,
            disabledAt: true,
            aegisSub: true,
        }
    });
    return res.status(200).send({ data: users.map(withAccess) });
}

export async function getMe(req, res) {
    const pref = await prisma.userPreference.findUnique({ where: { userId: req.user.id } });
    const { storedPermissions: stored, ...me } = req.user;
    return res.status(200).send({ ...me, custom: isCustom({ role: me.role, permissions: stored }), appearance: pref?.appearance ?? null });
}

/** Grava a aparência do painel do próprio usuário (nunca de outro: usa só req.user.id). */
export async function putMyAppearance(req, res) {
    const parsed = appearanceSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        return res.status(400).send({ error: parsed.error.format() });
    }
    const userId = req.user.id;
    await prisma.userPreference.upsert({
        where: { userId },
        create: { userId, appearance: parsed.data },
        update: { appearance: parsed.data },
    });
    return res.status(200).send(parsed.data);
}

/** Volta ao tema padrão. Idempotente. */
export async function deleteMyAppearance(req, res) {
    await prisma.userPreference.deleteMany({ where: { userId: req.user.id } });
    return res.status(204).send();
}
