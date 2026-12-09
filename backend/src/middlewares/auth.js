import { prisma } from '../prisma/client.js'
import { logging } from '../utils/logging/index.js'
import { verifyToken } from '../utils/jwt/index.js'
import { hashServiceToken, isServiceToken, SERVICE_TOKEN_PREFIX } from '../services/v1/service-accounts/token.js'
import { audit } from '../services/v1/audit/index.js'

export async function requireAuth(req, reply) {
    const logger = logging.getLogger(`${req?.logger?.name}.requireAuth`)
    const authHeader = req.headers['authorization']

    if (!authHeader?.startsWith('Bearer ')) {
        logger.warn('No token provided for authentication')
        return reply.code(401).send({ message: 'No token provided' })
    }

    const token = authHeader.split(' ')[1]

    try {
        // Valida o token (pode lançar erro)
        verifyToken(token)

        // Busca o usuário no banco
        const user = await prisma.user.findUnique({ where: { token } })
        if (!user) {
            throw new Error('User not found in database')
        }
        // logger.warn(`User authenticated: ${user.username}`)

        // Anexa o usuário à requisição
        req.user = {
            kind: 'user',
            id: user.id,
            username: user.username,
            role: user.role,
            email: user.email,
            root_path: user.root_path
        }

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

export function requireRole(...allowedRoles) {
    return async function (req, reply) {
        if (!req.user) {
            req.logger.warn('User is not authenticated. Method requireAuth must be called before requireRole') || console.log('User is not authenticated. Method requireAuth must be called before requireRole')
            return reply.code(401).send({ message: 'Unauthorized' });
        }

        const role = req.user?.role;
        if (!role || !allowedRoles.includes(role)) {
            return reply.code(403).send({ message: 'Insufficient role' });
        } 
    };
}