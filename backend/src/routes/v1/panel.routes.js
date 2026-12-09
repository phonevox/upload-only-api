import { panelLogin, panelLogout } from "../../controllers/v1/panel.controller.js";
import { requireAuth } from "../../middlewares/auth.js";

// Sessão do painel (web): expira. O POST /v1/users/login continua igual para centrais e scripts.
export default async function panelRoutes(fastify) {
    fastify.post('/panel/login', panelLogin)
    fastify.post('/panel/logout', { onRequest: [requireAuth], handler: panelLogout })
}
