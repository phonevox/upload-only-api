import { listAuditSchema } from "../../schemas/v1/audit.schema.js";
import { listAudit } from "../../services/v1/audit/index.js";

/** Registro de auditoria, do mais novo ao mais antigo, paginado por cursor (id). */
export async function getAudit(req, res) {
    const parsed = listAuditSchema.safeParse(req.query ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    return res.send(await listAudit(parsed.data));
}
