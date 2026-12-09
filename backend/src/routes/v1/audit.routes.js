import { getAudit } from "../../controllers/v1/audit.controller.js";
import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { Roles } from "../../enums/index.js";

// Só leitura: ninguém edita nem apaga a auditoria pela API.
export default async function auditRoutes(fastify) {
    fastify.get('/audit', { onRequest: [requireAuth, requireRole(Roles.ADMIN, Roles.SUPERADMIN)], handler: getAudit })
}
