import { prisma } from '../prisma/client.js'
import { logging } from '../utils/logging/index.js'
import { verifyToken } from '../utils/jwt/index.js'
import { hashServiceToken, isProvisioningToken, isServiceToken, SERVICE_TOKEN_PREFIX } from '../services/v1/service-accounts/token.js'
import { audit } from '../services/v1/audit/index.js'
import { effectivePermissions } from '../services/v1/permissions/index.js'
import { isSessionToken, resolveSession } from '../services/v1/sessions/index.js'

/**
 * Pessoa como as rotas a veem. Permissões lidas do banco a cada requisição: mudança vale na hora.
 * `fromAegis`: a sessão entrou pelo Aegis e vale com as permissões do token (o Aegis decide).
 */
const personOf = (user, fromAegis = null) => ({
    kind: 'user',
    id: user.id,
    username: user.username,
    role: user.role,
    email: user.email,
    root_path: user.root_path,
    permissions: fromAegis ?? effectivePermissions(user),
    via: fromAegis ? 'aegis' : 'password',
    storedPermissions: user.permissions ?? null,
})

export async function requireAuth(req, reply) {
    const logger = logging.getLogger(`${req?.logger?.name}.requireAuth`)
    const authHeader = req.headers['authorization']

    if (!authHeader?.startsWith('Bearer ')) {
        logger.warn('No token provided for authentication')
        return reply.code(401).send({ message: 'No token provided' })
    }

    const token = authHeader.split(' ')[1]

    // sessão do painel: expira; 401 com código para o painel avisar "você foi desconectado"
    if (isSessionToken(token)) {
        const s = await resolveSession(token)
        const found = s.status === 'ok' ? await prisma.user.findUnique({ where: { id: s.userId } }) : null
        const user = found?.disabledAt ? null : found // desativada: a sessão não vale mais
        if (!user) {
            if (s.status === 'expired') {
                const who = await prisma.user.findUnique({ where: { id: s.userId } }).catch(() => null)
                audit({ actorType: 'user', actor: who?.username ?? null, action: 'auth.session_expired', ok: true, ip: req.ip ?? null, details: { reason: s.reason } })
            }
            return reply.code(401).send({ message: 'Session expired', code: 'session_expired' })
        }
        req.user = personOf(user, s.permissions)
        return
    }

    try {
        // Valida o token (pode lançar erro)
        verifyToken(token)

        // Busca o usuário no banco
        const user = await prisma.user.findUnique({ where: { token } })
        if (!user) {
            throw new Error('User not found in database')
        }
        if (user.disabledAt) {
            throw new Error('User is disabled')
        }
        // logger.warn(`User authenticated: ${user.username}`)

        req.user = personOf(user)

    } catch (err) {
        logger.warn(`Authentication failed: ${err?.message || err}`)
        return reply.code(401).send({ message: 'Invalid token' })
    }
}

/**
 * Upload: aceita token de conta de serviço (uoe_svc_..., uma central) ou o login de pessoa.
 * Token de serviço nunca passa por requireAuth: em qualquer outra rota ele não é um JWT e é recusado.
 */
export async function requireUploader(req, reply) {
    const authHeader = req.headers['authorization']
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
    if (!bearer?.startsWith(SERVICE_TOKEN_PREFIX)) {
        await requireAuth(req, reply)
        // login de pessoa recusado: o caso típico é central antiga com token invalidado por um login novo
        if (!req.user) {
            audit({ actorType: 'user', actor: null, action: 'upload', ok: false, ip: req.ip ?? null,
                details: { reason: bearer ? 'invalid_token' : 'no_token' } })
            return reply // requireAuth já respondeu 401
        }
        // conta de serviço nunca chega aqui; pessoa precisa da permissão de upload
        if (!req.user.permissions.includes('upload')) {
            audit({ actorType: 'user', actor: req.user.username, action: 'upload', ok: false, ip: req.ip ?? null, details: { reason: 'no_permission' } })
            return reply.code(403).send({ message: 'Sem permissão para isso.' })
        }
        return
    }

    const logger = logging.getLogger(`${req?.logger?.name}.requireUploader`)
    const account = isServiceToken(bearer)
        ? await prisma.serviceAccount.findUnique({ where: { tokenHash: hashServiceToken(bearer) } })
        : null
    if (!account || account.revokedAt) {
        logger.warn(`Service token rejected (${account ? 'revoked' : 'unknown'})`)
        // ator nulo: o token não prova quem é; a conta (se existe) vai só nos detalhes
        audit({ actorType: 'service', actor: null, action: 'upload', ok: false, ip: req.ip ?? null,
            details: account ? { reason: 'revoked', account: account.name } : { reason: 'invalid_token' } })
        return reply.code(401).send({ message: 'Invalid token' })
    }
    req.user = { kind: 'service', id: account.id, username: `svc:${account.name}`, role: null, email: null, root_path: account.root_path }
}

/**
 * Chave de provisionamento (uoe_prv_...): só para POST /v1/provision/centrals.
 * Qualquer outra credencial é recusada aqui, e a chave é recusada em todas as outras rotas
 * (não é JWT nem sessão, então requireAuth/requireUploader não a aceitam).
 */
export async function requireProvisioner(req, reply) {
    const authHeader = req.headers['authorization']
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
    const key = isProvisioningToken(bearer)
        ? await prisma.provisioningKey.findUnique({ where: { tokenHash: hashServiceToken(bearer) } })
        : null
    if (!key || key.revokedAt) {
        audit({ actorType: 'service', actor: null, action: 'service.create', ok: false, ip: req.ip ?? null,
            details: key ? { reason: 'revoked', key: key.name } : { reason: bearer ? 'invalid_token' : 'no_token' } })
        return reply.code(401).send({ message: 'Invalid token' })
    }
    req.user = { kind: 'provisioner', id: key.id, username: `prv:${key.name}`, role: null, email: null, root_path: null }
}

/** Exige uma permissão (services/v1/permissions). Use depois de requireAuth. */
export function requirePermission(key) {
    return async function (req, reply) {
        if (!req.user) return reply.code(401).send({ message: 'Unauthorized' })
        if (!req.user.permissions?.includes(key)) return reply.code(403).send({ message: 'Sem permissão para isso.' })
    }
}
