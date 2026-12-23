import pkg from '../package.json' with { type: 'json' }
import fastify from './utils/config/index.js'
import uploadRoutes from './routes/v1/upload.routes.js'
import userRoutes from './routes/v1/users.routes.js'
import rotatorRoutes from './routes/v1/rotator.routes.js'
import serviceAccountRoutes from './routes/v1/service-accounts.routes.js'
import auditRoutes from './routes/v1/audit.routes.js'
import panelRoutes from './routes/v1/panel.routes.js'
import provisioningRoutes from './routes/v1/provisioning.routes.js'
import alertRoutes from './routes/v1/alerts.routes.js'
import aegisRoutes from './routes/v1/aegis.routes.js'
import { aegisConfig } from './services/v1/aegis/index.js'

/** Sobe a API HTTP. Devolve a instância do Fastify (para close() no encerramento). */
export async function startApi() {
    aegisConfig() // AEGIS_ENABLED=true sem as outras variáveis: para aqui, dizendo o que falta
    fastify.get('/health', async () => ({ status: 'ok', version: pkg.version }))
    fastify.register(uploadRoutes, { prefix: '/v1' })
    fastify.register(userRoutes, { prefix: '/v1' })
    fastify.register(rotatorRoutes, { prefix: '/v1' })
    fastify.register(serviceAccountRoutes, { prefix: '/v1' })
    fastify.register(auditRoutes, { prefix: '/v1' })
    fastify.register(panelRoutes, { prefix: '/v1' })
    fastify.register(provisioningRoutes, { prefix: '/v1' })
    fastify.register(alertRoutes, { prefix: '/v1' })
    fastify.register(aegisRoutes, { prefix: '/v1' })
    await fastify.listen({ port: Number(process.env.FASTIFY_PORT) || 3000, host: '0.0.0.0' })
    return fastify
}
