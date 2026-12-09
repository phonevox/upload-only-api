import { getRotatorConfig, updateRotatorConfig, getRotatorStatus, startRotatorRun, listRotatorRuns, getRotatorRun } from "../../controllers/v1/rotator.controller.js";
import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { Roles } from "../../enums/index.js";

export default async function rotatorRoutes(fastify, opts) {
    const onRequest = [requireAuth, requireRole(Roles.ADMIN, Roles.SUPERADMIN)]
    fastify.get('/rotator/config', { onRequest, handler: getRotatorConfig })
    fastify.patch('/rotator/config', { onRequest, handler: updateRotatorConfig })
    fastify.get('/rotator/status', { onRequest, handler: getRotatorStatus })
    fastify.post('/rotator/runs', { onRequest, handler: startRotatorRun })
    fastify.get('/rotator/runs', { onRequest, handler: listRotatorRuns })
    fastify.get('/rotator/runs/:id', { onRequest, handler: getRotatorRun }) // :id = runId ou "last"
}
