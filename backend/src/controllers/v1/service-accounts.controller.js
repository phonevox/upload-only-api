import { createServiceAccountSchema, updateServiceAccountSchema } from "../../schemas/v1/service-account.schema.js";
import { generateServiceToken } from "../../services/v1/service-accounts/token.js";
import { prisma } from "../../prisma/client.js";

const NOT_FOUND = { error: "Conta de serviço não encontrada." };
const DUPLICATE = { error: "Já existe uma conta de serviço com esse nome." };

// nunca devolve o hash; o token em si só sai na criação e ao gerar um novo
const view = ({ tokenHash, ...a }) => a;
const accountId = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
};

/** Roda uma escrita por id; P2025 (não existe) vira 404. */
async function byId(req, res, fn) {
    const id = accountId(req);
    if (!id) return res.status(404).send(NOT_FOUND);
    try {
        return await fn(id);
    } catch (err) {
        if (err?.code === "P2025") return res.status(404).send(NOT_FOUND);
        throw err;
    }
}

export async function listServiceAccounts(req, res) {
    const rows = await prisma.serviceAccount.findMany({ orderBy: { name: "asc" } });
    return res.send({ data: rows.map(view) });
}

export async function createServiceAccount(req, res) {
    const parsed = createServiceAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    const { token, hash, prefix } = generateServiceToken();
    try {
        const account = await prisma.serviceAccount.create({
            data: { ...parsed.data, tokenHash: hash, tokenPrefix: prefix, createdBy: req.user.username },
        });
        return res.status(201).send({ account: view(account), token });
    } catch (err) {
        if (err?.code === "P2002") return res.status(409).send(DUPLICATE);
        throw err;
    }
}

export async function updateServiceAccount(req, res) {
    const parsed = updateServiceAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    return byId(req, res, async (id) => res.send(view(await prisma.serviceAccount.update({ where: { id }, data: parsed.data }))));
}

export async function regenerateServiceToken(req, res) {
    const { token, hash, prefix } = generateServiceToken();
    return byId(req, res, async (id) => {
        const account = await prisma.serviceAccount.update({ where: { id }, data: { tokenHash: hash, tokenPrefix: prefix } });
        return res.send({ account: view(account), token });
    });
}

export async function revokeServiceAccount(req, res) {
    return byId(req, res, async (id) => res.send(view(await prisma.serviceAccount.update({ where: { id }, data: { revokedAt: new Date() } }))));
}

export async function restoreServiceAccount(req, res) {
    return byId(req, res, async (id) => res.send(view(await prisma.serviceAccount.update({ where: { id }, data: { revokedAt: null } }))));
}

export async function deleteServiceAccount(req, res) {
    return byId(req, res, async (id) => {
        await prisma.serviceAccount.delete({ where: { id } });
        return res.status(204).send();
    });
}
