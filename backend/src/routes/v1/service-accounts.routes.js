import {
    listServiceAccounts, createServiceAccount, updateServiceAccount, regenerateServiceToken,
    revokeServiceAccount, restoreServiceAccount, deleteServiceAccount,
} from "../../controllers/v1/service-accounts.controller.js";
import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { Roles } from "../../enums/index.js";

// Contas de serviço (centrais): só admin/superadmin gerenciam. O token de serviço em si não entra aqui.
export default async function serviceAccountRoutes(fastify) {
    const onRequest = [requireAuth, requireRole(Roles.ADMIN, Roles.SUPERADMIN)];
    fastify.get('/service-accounts', { onRequest, handler: listServiceAccounts })
    fastify.post('/service-accounts', { onRequest, handler: createServiceAccount })
    fastify.patch('/service-accounts/:id', { onRequest, handler: updateServiceAccount })
    fastify.post('/service-accounts/:id/token', { onRequest, handler: regenerateServiceToken })
    fastify.post('/service-accounts/:id/revoke', { onRequest, handler: revokeServiceAccount })
    fastify.post('/service-accounts/:id/restore', { onRequest, handler: restoreServiceAccount })
    fastify.delete('/service-accounts/:id', { onRequest, handler: deleteServiceAccount })
}
