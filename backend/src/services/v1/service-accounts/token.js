import crypto from 'node:crypto';

// Token de conta de serviço (central). O banco guarda só o sha256; o token em si aparece uma vez.
export const SERVICE_TOKEN_PREFIX = 'uoe_svc_';
const BODY = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url

export const hashServiceToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const isServiceToken = (bearer) =>
  typeof bearer === 'string' && bearer.startsWith(SERVICE_TOKEN_PREFIX) && BODY.test(bearer.slice(SERVICE_TOKEN_PREFIX.length));

function generate(prefix) {
  const token = prefix + crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashServiceToken(token), prefix: token.slice(prefix.length, prefix.length + 8) };
}

export const generateServiceToken = () => generate(SERVICE_TOKEN_PREFIX);

// Chave de provisionamento: só cria centrais (POST /v1/provision/centrals). Mesmo formato, outro prefixo.
export const PROVISIONING_TOKEN_PREFIX = 'uoe_prv_';
export const isProvisioningToken = (bearer) =>
  typeof bearer === 'string' && bearer.startsWith(PROVISIONING_TOKEN_PREFIX) && BODY.test(bearer.slice(PROVISIONING_TOKEN_PREFIX.length));
export const generateProvisioningToken = () => generate(PROVISIONING_TOKEN_PREFIX);
