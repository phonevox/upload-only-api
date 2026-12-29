// Login do painel pelo Aegis (OIDC, Authorization Code + PKCE). Desligado por padrão: AEGIS_ENABLED=true liga.
// Guia do Aegis: docs/integration-guide.md do repositório do Aegis.
import crypto from 'node:crypto';
import NodeCache from 'node-cache';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { PERMISSIONS, withDependencies } from '../permissions/index.js';

const REQUIRED = ['AEGIS_ISSUER', 'AEGIS_CLIENT_ID', 'AEGIS_CLIENT_SECRET', 'AEGIS_REDIRECT_URI'];

/** AEGIS_ONLY=true: só o Aegis abre o painel; o login por usuário e senha fica desligado. */
export const aegisOnly = (env = process.env) => env.AEGIS_ONLY === 'true';

/** A config do Aegis, ou null quando desligado. Ligado e incompleto: lança (o boot para e diz o que falta). */
export function aegisConfig(env = process.env) {
  const only = aegisOnly(env);
  if (env.AEGIS_ENABLED !== 'true') {
    if (only) throw new Error('AEGIS_ONLY=true precisa de AEGIS_ENABLED=true');
    return null;
  }
  // só Aegis: sem o webhook, quem perde o acesso no Aegis continuaria dentro até a sessão expirar
  const missing = [...REQUIRED, ...(only ? ['AEGIS_WEBHOOK_SECRET'] : [])].filter((k) => !env[k]);
  if (missing.length) throw new Error(`${only ? 'AEGIS_ONLY' : 'AEGIS_ENABLED'}=true, mas falta: ${missing.join(', ')}`);
  return {
    issuer: env.AEGIS_ISSUER.replace(/\/$/, ''),
    clientId: env.AEGIS_CLIENT_ID,
    clientSecret: env.AEGIS_CLIENT_SECRET,
    redirectUri: env.AEGIS_REDIRECT_URI,
    // o slug do aplicativo no Aegis: as permissões chegam como <slug>:<recurso>:<ação>
    slug: env.AEGIS_APP_SLUG || 'uoe',
    webhookSecret: env.AEGIS_WEBHOOK_SECRET || null,
    only,
  };
}

/** A chave do Aegis de uma permissão do UOE: panel.view vira uoe:panel:view; upload e download ficam em files. */
export const aegisKey = (slug, p) => `${slug}:${p.includes('.') ? p.replace('.', ':') : `files:${p}`}`;

/** As permissões do UOE que o token dá. Chave desconhecida é ignorada; as dependências entram junto. */
export function fromAegis(slug, keys) {
  const given = new Set(Array.isArray(keys) ? keys : []);
  return withDependencies(PERMISSIONS.filter((p) => given.has(aegisKey(slug, p))));
}

/** Motivo de uma entrada recusada; vai para a tela de login como #aegis_error=<reason>. */
export class AegisError extends Error {
  constructor(reason, detail) {
    super(detail ?? reason);
    this.reason = reason;
  }
}

// ponytail: logins em andamento na memória, então só vale com um processo de API (o compose sobe um).
// Com mais de um, guardar no banco.
const pending = new NodeCache({ stdTTL: 600, checkperiod: 120 });
const meta = new Map();
const keys = new Map();

async function discover(issuer) {
  if (!meta.has(issuer)) {
    const p = fetch(`${issuer}/.well-known/openid-configuration`).then(async (r) => {
      if (!r.ok) throw new Error(`discovery do Aegis respondeu ${r.status}`);
      const m = await r.json();
      if (m.issuer !== issuer) throw new Error('o issuer do discovery não é o AEGIS_ISSUER');
      return m;
    });
    meta.set(issuer, p);
    p.catch(() => meta.delete(issuer)); // falhou: tenta de novo na próxima vez
  }
  return meta.get(issuer);
}

const jwksOf = (m) => {
  if (!keys.has(m.jwks_uri)) keys.set(m.jwks_uri, createRemoteJWKSet(new URL(m.jwks_uri)));
  return keys.get(m.jwks_uri);
};

/** Começa a entrada: o endereço do Aegis e o state, que também vai num cookie (prende a volta a este navegador). */
export async function startLogin(cfg) {
  const m = await discover(cfg.issuer);
  const state = crypto.randomBytes(16).toString('base64url');
  const nonce = crypto.randomBytes(16).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  pending.set(state, { nonce, verifier });
  const url = new URL(m.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: 'openid profile email',
    state,
    nonce,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return { url: url.toString(), state };
}

/**
 * Termina a entrada: confere o state (o do cookie e o guardado), troca o código, valida os dois tokens.
 * Devolve { sub, email, emailVerified, orgId, permissions } (permissões já no formato do UOE). Lança AegisError.
 */
export async function finishLogin(cfg, { code, state, iss, cookieState }) {
  const saved = typeof state === 'string' && state === cookieState ? pending.take(state) : undefined;
  if (!saved) throw new AegisError('state');
  if (iss !== undefined && iss !== cfg.issuer) throw new AegisError('issuer');
  if (typeof code !== 'string' || !code) throw new AegisError('denied');
  const m = await discover(cfg.issuer);
  const basic = Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`).toString('base64');
  const res = await fetch(m.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, code_verifier: saved.verifier, client_id: cfg.clientId }),
  });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.id_token || !t.access_token) throw new AegisError('token', t.error ?? `token respondeu ${res.status}`);
  const opts = { issuer: cfg.issuer, audience: cfg.clientId, algorithms: ['RS256'] };
  const jwks = jwksOf(m);
  const verify = (jwt, extra) => jwtVerify(jwt, jwks, { ...opts, ...extra }).catch((e) => {
    throw new AegisError('token', e.message);
  });
  const { payload: id } = await verify(t.id_token);
  const { payload: at } = await verify(t.access_token, { typ: 'at+jwt' });
  if (id.nonce !== saved.nonce || at.sub !== id.sub) throw new AegisError('token', 'nonce ou sub não batem');
  return {
    sub: id.sub,
    email: typeof id.email === 'string' ? id.email : null,
    emailVerified: id.email_verified === true,
    orgId: at.org_id,
    permissions: fromAegis(cfg.slug, at.permissions),
  };
}

const TOLERANCE_S = 5 * 60;

/** Confere a assinatura (Standard Webhooks) e a idade de uma chamada do Aegis; devolve o evento ou null. */
export function verifyWebhook(secret, headers, raw, now = Date.now()) {
  const id = headers['webhook-id'];
  const ts = headers['webhook-timestamp'];
  const sent = headers['webhook-signature'];
  if (!id || !ts || !sent || !(Math.abs(now / 1000 - Number(ts)) <= TOLERANCE_S)) return null;
  const want = crypto.createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${ts}.${raw}`).digest();
  const good = String(sent).split(' ').some((s) => {
    const got = Buffer.from(s.startsWith('v1,') ? s.slice(3) : '', 'base64');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  });
  if (!good) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
