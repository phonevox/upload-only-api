import {
    listServiceAccounts, createServiceAccount, updateServiceAccount, regenerateServiceToken,
    revokeServiceAccount, restoreServiceAccount, deleteServiceAccount,
} from "../../controllers/v1/service-accounts.controller.js";
import { requireAuth, requirePermission } from "../../middlewares/auth.js";

// Contas de serviço (centrais): ver exige panel.view; mexer exige panel.operate. O token de serviço em si não entra aqui.
export default async function serviceAccountRoutes(fastify) {
    const view = [requireAuth, requirePermission('panel.view')];
    const onRequest = [requireAuth, requirePermission('panel.operate')];
    fastify.get('/service-accounts', { onRequest: view, handler: listServiceAccounts })
    fastify.post('/service-accounts', { onRequest, handler: createServiceAccount })
    fastify.patch('/service-accounts/:id', { onRequest, handler: updateServiceAccount })
    fastify.post('/service-accounts/:id/token', { onRequest, handler: regenerateServiceToken })
    fastify.post('/service-accounts/:id/revoke', { onRequest, handler: revokeServiceAccount })
    fastify.post('/service-accounts/:id/restore', { onRequest, handler: restoreServiceAccount })
    fastify.delete('/service-accounts/:id', { onRequest, handler: deleteServiceAccount })
}
