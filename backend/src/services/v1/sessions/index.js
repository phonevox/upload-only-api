import crypto from 'node:crypto';
import { prisma } from '../../../prisma/client.js';

// Sessão do painel: expira, ao contrário do token de API (que centrais e scripts usam e nunca expira).
// O banco guarda só o sha256; o token em si fica no navegador.
export const SESSION_PREFIX = 'uoe_ses_';
export const SESSION_IDLE_MS = 12 * 3600_000; // sem uso por 12h: expira
export const SESSION_MAX_MS = 7 * 86_400_000; // no máximo 7 dias desde o login, mesmo com uso
const TOUCH_MS = 60_000; // renova o "último uso" no máximo uma vez por minuto
const BODY = /^[A-Za-z0-9_-]{43}$/;

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
export const isSessionToken = (bearer) =>
  typeof bearer === 'string' && bearer.startsWith(SESSION_PREFIX) && BODY.test(bearer.slice(SESSION_PREFIX.length));

export async function createSession(userId, now = new Date()) {
  const token = SESSION_PREFIX + crypto.randomBytes(32).toString('base64url');
  await prisma.panelSession.create({ data: { tokenHash: hash(token), userId, createdAt: now, lastSeenAt: now } });
  return { token };
}

/**
 * { status: 'ok', userId } | { status: 'expired', userId } | { status: 'unknown' }.
 * Expirada é apagada na hora; válida tem o último uso renovado.
 */
export async function resolveSession(token, now = new Date()) {
  if (!isSessionToken(token)) return { status: 'unknown' };
  const s = await prisma.panelSession.findUnique({ where: { tokenHash: hash(token) } });
  if (!s) return { status: 'unknown' };
  const idle = now - new Date(s.lastSeenAt) > SESSION_IDLE_MS;
  const tooOld = now - new Date(s.createdAt) > SESSION_MAX_MS;
  if (idle || tooOld) {
    await prisma.panelSession.delete({ where: { id: s.id } }).catch(() => {});
    return { status: 'expired', userId: s.userId, reason: tooOld ? 'max_age' : 'idle' };
  }
  if (now - new Date(s.lastSeenAt) > TOUCH_MS) await prisma.panelSession.update({ where: { id: s.id }, data: { lastSeenAt: now } });
  return { status: 'ok', userId: s.userId };
}

export async function endSession(token) {
  if (!isSessionToken(token)) return;
  await prisma.panelSession.deleteMany({ where: { tokenHash: hash(token) } });
}
