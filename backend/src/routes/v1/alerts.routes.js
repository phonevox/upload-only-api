import { getAlerts, getAlertSettings, pingAlerts, testAlerts, updateAlertSettings } from "../../controllers/v1/alerts.controller.js";
import { requireAuth, requirePermission } from "../../middlewares/auth.js";

// Alertas das centrais: ver exige panel.view; configurar e testar o Discord exige panel.configure.
export default async function alertRoutes(fastify) {
    const view = [requireAuth, requirePermission('panel.view')];
    const configure = [requireAuth, requirePermission('panel.configure')];
    fastify.get('/alerts', { onRequest: view, handler: getAlerts })
    fastify.get('/alerts/config', { onRequest: view, handler: getAlertSettings })
    fastify.patch('/alerts/config', { onRequest: configure, handler: updateAlertSettings })
    fastify.post('/alerts/test', { onRequest: configure, handler: testAlerts })
    fastify.post('/alerts/ping', { onRequest: configure, handler: pingAlerts })
}
