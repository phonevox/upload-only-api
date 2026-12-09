import { getAudit } from "../../controllers/v1/audit.controller.js";
import { requireAuth, requirePermission } from "../../middlewares/auth.js";

// Só leitura: ninguém edita nem apaga a auditoria pela API.
export default async function auditRoutes(fastify) {
    fastify.get('/audit', { onRequest: [requireAuth, requirePermission('panel.audit')], handler: getAudit })
}
