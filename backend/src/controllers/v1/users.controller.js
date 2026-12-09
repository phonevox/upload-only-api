import { registerUserSchema, loginUserSchema, updateUserSchema, deleteUserSchema, appearanceSchema } from "../../schemas/v1/user.schema.js";
import { generateHash, comparePassword } from "../../utils/bcrypt/index.js";
import { tokenify, verifyToken } from "../../utils/jwt/index.js";
import { prisma } from "../../prisma/client.js";
import { publishEvent } from "../../utils/events/index.js";
import { auditReq, diff } from "../../services/v1/audit/request.js";

// A conta root (criada pelo seed) é a chave de recuperação: ninguém apaga, ninguém tira o papel, só ela se edita.
const ROOT_USERNAME = "root";
const ROOT_PROTECTED = { error: "A conta root é protegida: não pode ser apagada nem perder o papel, e só ela mesma se edita." };
const SELF_DELETE = { error: "Você não pode apagar a própria conta." };

// só superadmin cria, promove, edita ou remove superadmin
const forbidsSuperadmin = (actor, ...roles) => actor.role !== 'superadmin' && roles.includes('superadmin');
const SUPERADMIN_ONLY = { error: "Only a superadmin can manage superadmin users." };

export async function registerUser(req, res) {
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
    const email = validatedData.email ?? null;
    const role = validatedData.role ?? 'user';

    if (forbidsSuperadmin(req.user, role)) {
        auditReq(req, 'user.create', { target: username, ok: false, details: { reason: 'forbidden_superadmin', role } });
        return res.status(403).send(SUPERADMIN_ONLY);
    }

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
            token
        }
    });

    req.logger.trace("Root path is: " + user.root_path);

    publishEvent("user.registered", { username: user.username, role: user.role });
    auditReq(req, 'user.create', { target: user.username, details: { role: user.role, email: user.email, root_path: user.root_path } });

    return res.status(201).send({
        username: user.username,
        role: user.role,
    });
}


export async function loginUser(req, res) {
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

    const { username, password, email, role, root_path } = validatedData;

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
    if (password !== undefined) updateData.password = await generateHash(password);

    const changes = diff(existingUser, updateData); // antes do update: "from" é o valor de agora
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
    if (forbidsSuperadmin(req.user, user.role)) {
        auditReq(req, 'user.delete', { target: username, ok: false, details: { reason: 'forbidden_superadmin' } });
        return res.status(403).send(SUPERADMIN_ONLY);
    }

    await prisma.user.delete({ where: { username } });
    auditReq(req, 'user.delete', { target: username, details: { role: user.role } });

    req.logger.warn(`User '${username}' deleted by user ${req.user.username} (${req.user.role})");`);    

    return res.status(204).send({ message: "User deleted successfully." });
}

export async function listUsers(req, res) {
    req.logger.debug(`User ${req.user.username} (${req.user.role}) is requesting list of users`);
    const users = await prisma.user.findMany({
        select: {
            id: true,
            username: true,
            email: true,
            role: true,
            root_path: true,
        }
    });
    return res.status(200).send({data: users});
}

export async function getMe(req, res) {
    const pref = await prisma.userPreference.findUnique({ where: { userId: req.user.id } });
    return res.status(200).send({ ...req.user, appearance: pref?.appearance ?? null });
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
