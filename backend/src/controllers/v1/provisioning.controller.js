import { createProvisioningKeySchema, updateProvisioningKeySchema } from "../../schemas/v1/provisioning.schema.js";
import { createServiceAccountSchema } from "../../schemas/v1/service-account.schema.js";
import { generateProvisioningToken, generateServiceToken } from "../../services/v1/service-accounts/token.js";
import { prisma } from "../../prisma/client.js";
import { auditReq, diff } from "../../services/v1/audit/request.js";

const NOT_FOUND = { error: "Chave de provisionamento não encontrada." };
const DUPLICATE_KEY = { error: "Já existe uma chave com esse nome." };
const DUPLICATE_CENTRAL = { error: "Já existe uma central com esse nome. Para reinstalar, gere um token novo para ela no painel." };

// nunca devolve o hash; o token em si só sai na criação
const view = ({ tokenHash, ...k }) => k;
const keyId = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
};

/** Roda uma escrita por id; P2025 (não existe) vira 404. */
async function byId(req, res, fn) {
    const id = keyId(req);
    if (!id) return res.status(404).send(NOT_FOUND);
    try {
        return await fn(id);
    } catch (err) {
        if (err?.code === "P2025") return res.status(404).send(NOT_FOUND);
        throw err;
    }
}

export async function listProvisioningKeys(req, res) {
    const rows = await prisma.provisioningKey.findMany({ orderBy: { name: "asc" } });
    return res.send({ data: rows.map(view) });
}

export async function createProvisioningKey(req, res) {
    const parsed = createProvisioningKeySchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    const { token, hash, prefix } = generateProvisioningToken();
    try {
        const key = await prisma.provisioningKey.create({
            data: { ...parsed.data, tokenHash: hash, tokenPrefix: prefix, createdBy: req.user.username },
        });
        auditReq(req, 'service.key.create', { target: key.name });
        return res.status(201).send({ key: view(key), token });
    } catch (err) {
        if (err?.code === "P2002") {
            auditReq(req, 'service.key.create', { target: parsed.data.name, ok: false, details: { reason: 'already_exists' } });
            return res.status(409).send(DUPLICATE_KEY);
        }
        throw err;
    }
}

export async function updateProvisioningKey(req, res) {
    const parsed = updateProvisioningKeySchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    return byId(req, res, async (id) => {
        const before = { ...(await prisma.provisioningKey.findUnique({ where: { id } })) };
        try {
            const key = await prisma.provisioningKey.update({ where: { id }, data: parsed.data });
            auditReq(req, 'service.key.update', { target: key.name, details: { changes: diff(before, parsed.data) } });
            return res.send(view(key));
        } catch (err) {
            if (err?.code === "P2002") return res.status(409).send(DUPLICATE_KEY);
            throw err;
        }
    });
}

export async function revokeProvisioningKey(req, res) {
    return byId(req, res, async (id) => {
        const key = await prisma.provisioningKey.update({ where: { id }, data: { revokedAt: new Date() } });
        auditReq(req, 'service.key.revoke', { target: key.name });
        return res.send(view(key));
    });
}

export async function deleteProvisioningKey(req, res) {
    return byId(req, res, async (id) => {
        const key = await prisma.provisioningKey.delete({ where: { id } });
        auditReq(req, 'service.key.delete', { target: key.name });
        return res.status(204).send();
    });
}

/**
 * A central se cadastrando com a chave (pvx autobackup setup). Só cria: uma central que já
 * existe dá 409 e nada muda nela (uma chave vazada não consegue derrubar central nenhuma).
 */
export async function provisionCentral(req, res) {
    const parsed = createServiceAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        auditReq(req, 'service.create', { target: req.body?.name ?? null, ok: false, details: { reason: 'bad_request' } });
        return res.status(400).send({ error: parsed.error.format() });
    }
    const { token, hash, prefix } = generateServiceToken();
    try {
        const account = await prisma.serviceAccount.create({
            data: { ...parsed.data, tokenHash: hash, tokenPrefix: prefix, createdBy: req.user.username },
        });
        await prisma.provisioningKey.update({ where: { id: req.user.id }, data: { lastUsedAt: new Date() } });
        auditReq(req, 'service.create', { target: account.name, details: { root_path: account.root_path } });
        const { tokenHash, ...accountView } = account;
        return res.status(201).send({ account: accountView, token });
    } catch (err) {
        if (err?.code === "P2002") {
            auditReq(req, 'service.create', { target: parsed.data.name, ok: false, details: { reason: 'already_exists' } });
            return res.status(409).send(DUPLICATE_CENTRAL);
        }
        throw err;
    }
}
