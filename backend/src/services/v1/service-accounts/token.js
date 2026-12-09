import crypto from 'node:crypto';

// Token de conta de serviço (central). O banco guarda só o sha256; o token em si aparece uma vez.
export const SERVICE_TOKEN_PREFIX = 'uoe_svc_';
const BODY = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url

export const hashServiceToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const isServiceToken = (bearer) =>
  typeof bearer === 'string' && bearer.startsWith(SERVICE_TOKEN_PREFIX) && BODY.test(bearer.slice(SERVICE_TOKEN_PREFIX.length));

export function generateServiceToken() {
  const token = SERVICE_TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashServiceToken(token), prefix: token.slice(SERVICE_TOKEN_PREFIX.length, SERVICE_TOKEN_PREFIX.length + 8) };
}
