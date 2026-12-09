import { getRotatorConfig, updateRotatorConfig, getRotatorStatus, startRotatorRun, listRotatorRuns, getRotatorRun } from "../../controllers/v1/rotator.controller.js";
import { requireAuth, requirePermission } from "../../middlewares/auth.js";

export default async function rotatorRoutes(fastify, opts) {
    const view = [requireAuth, requirePermission('panel.view')]
    fastify.get('/rotator/config', { onRequest: view, handler: getRotatorConfig })
    fastify.patch('/rotator/config', { onRequest: [requireAuth, requirePermission('panel.configure')], handler: updateRotatorConfig })
    fastify.get('/rotator/status', { onRequest: view, handler: getRotatorStatus })
    fastify.post('/rotator/runs', { onRequest: [requireAuth, requirePermission('panel.operate')], handler: startRotatorRun })
    fastify.get('/rotator/runs', { onRequest: view, handler: listRotatorRuns })
    fastify.get('/rotator/runs/:id', { onRequest: view, handler: getRotatorRun }) // :id = runId ou "last"
}
