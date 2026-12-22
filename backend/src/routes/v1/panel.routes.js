import { panelLogin, panelLogout } from "../../controllers/v1/panel.controller.js";
import { requireAuth } from "../../middlewares/auth.js";
import { aegisCallback, aegisInfo, aegisStart } from "../../controllers/v1/aegis.controller.js";

// Sessão do painel (web): expira. O POST /v1/users/login continua igual para centrais e scripts.
export default async function panelRoutes(fastify) {
    fastify.post('/panel/login', panelLogin)
    fastify.post('/panel/logout', { onRequest: [requireAuth], handler: panelLogout })
    // login pelo Aegis (AEGIS_ENABLED): o painel pergunta se está ligado, depois vai e volta pelo navegador
    fastify.get('/panel/aegis', aegisInfo)
    fastify.get('/panel/aegis/start', aegisStart)
    fastify.get('/panel/aegis/callback', aegisCallback)
}
