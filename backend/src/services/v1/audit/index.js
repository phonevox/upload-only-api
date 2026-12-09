import { prisma } from '../../../prisma/client.js';
import { logging } from '../../../utils/logging/index.js';

const logger = logging.getLogger(process.env.LOGGING_BASE_NAME + '.audit');

export const AUDIT_RETENTION_DAYS = 180;
const SECRET_KEYS = new Set(['password', 'token', 'tokenHash', 'authorization']);

export const CATEGORY_PREFIX = {
  users: 'user.',
  auth: 'auth.',
  services: 'service.',
  retention: 'retention.',
  rotator: 'rotator.',
  upload: 'upload',
};

/** Copia os detalhes sem segredos (em qualquer nível). */
function scrub(value) {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !SECRET_KEYS.has(k)).map(([k, v]) => [k, scrub(v)]));
  }
  return value;
}

/**
 * Grava um evento de auditoria. Nunca rejeita: falha aqui vira só log, e a ação auditada segue.
 * evt: { actorType: 'user'|'service'|'system', actor: string|null, action, target?, ok, ip?, details? }
 */
export async function audit({ actorType, actor = null, action, target = null, ok, ip = null, details = null }) {
  try {
    await prisma.auditEvent.create({
      data: { at: new Date(), actorType, actor, action, target: target == null ? null : String(target), ok: !!ok, ip, details: details == null ? undefined : scrub(details) },
    });
  } catch (err) {
    logger.error(`Falha ao gravar auditoria '${action}': ${err?.message || err}`);
  }
}

/** Do mais novo ao mais antigo, paginado por id. */
export async function listAudit({ category, actor, ok, from, to, limit = 50, cursor } = {}) {
  const where = {};
  if (category) where.action = { startsWith: CATEGORY_PREFIX[category] };
  if (actor) where.actor = { contains: actor, mode: 'insensitive' };
  if (ok !== undefined) where.ok = ok;
  if (from || to) where.at = { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) };
  if (cursor) where.id = { lt: cursor };
  const rows = await prisma.auditEvent.findMany({ where, orderBy: { id: 'desc' }, take: limit + 1 });
  const data = rows.slice(0, limit);
  return { data, nextCursor: rows.length > limit ? data[data.length - 1].id : null };
}

/** Apaga eventos com mais de AUDIT_RETENTION_DAYS. Devolve quantos. */
export async function purgeAudit(now = new Date()) {
  const lt = new Date(now.getTime() - AUDIT_RETENTION_DAYS * 86_400_000);
  const { count } = await prisma.auditEvent.deleteMany({ where: { at: { lt } } });
  return count;
}
