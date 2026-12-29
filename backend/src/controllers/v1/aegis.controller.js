import crypto from 'node:crypto';
import { prisma } from '../../prisma/client.js';
import { logging } from '../../utils/logging/index.js';
import { audit } from '../../services/v1/audit/index.js';
import { auditReq } from '../../services/v1/audit/request.js';
import { aegisConfig, AegisError, finishLogin, startLogin, verifyWebhook } from '../../services/v1/aegis/index.js';
import { createSession, endAegisSessions } from '../../services/v1/sessions/index.js';

const COOKIE = 'uoe_aegis_state';
const COOKIE_PATH = '/v1/panel/aegis';

/** O cookie do state: só neste caminho, 10 min, fora do alcance do JavaScript. */
function stateCookie(cfg, value, maxAge) {
  const secure = cfg.redirectUri.startsWith('https:') ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=${COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

function cookieValue(req) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return undefined;
}

/** O painel, depois da volta: a sessão ou o motivo vão no fragmento (não chega a logs nem ao servidor). */
const panelUrl = (cfg, hash) => new URL(`/#${new URLSearchParams(hash)}`, cfg.redirectUri).toString();

/** Para o painel saber como se entra: com senha, com os dois ou só com o Aegis. */
export async function aegisInfo(req, res) {
  const cfg = aegisConfig();
  return res.send({ enabled: !!cfg, only: !!cfg?.only });
}

export async function aegisStart(req, res) {
  const cfg = aegisConfig();
  if (!cfg) return res.status(404).send({ error: 'O login pelo Aegis está desligado.' });
  const { url, state } = await startLogin(cfg);
  return res.header('set-cookie', stateCookie(cfg, state, 600)).redirect(url);
}

/** Só Aegis: quem entra pela primeira vez ganha a conta aqui. Ela não vale nada sem o Aegis: sem senha, token ou permissão. */
async function createAccount(r) {
  if (!r.email || !r.emailVerified) throw new AegisError('unverified');
  try {
    return await prisma.user.create({
      data: { username: r.email, email: r.email, role: 'user', permissions: [], password: '!', token: crypto.randomUUID(), aegisSub: r.sub },
    });
  } catch (err) {
    if (err?.code === 'P2002') throw new AegisError('email_in_use', r.email);
    throw err;
  }
}

/** A conta do UOE desta pessoa: pelo sub; na primeira vez, pelo e-mail confirmado no Aegis (e grava o sub). */
async function accountOf(r) {
  const linked = await prisma.user.findUnique({ where: { aegisSub: r.sub } });
  if (linked) return linked;
  if (!r.email) return null;
  const byEmail = await prisma.user.findFirst({ where: { email: { equals: r.email, mode: 'insensitive' }, aegisSub: null } });
  if (!byEmail) return null;
  if (!r.emailVerified) throw new AegisError('unverified');
  return prisma.user.update({ where: { id: byEmail.id }, data: { aegisSub: r.sub } });
}

export async function aegisCallback(req, res) {
  const cfg = aegisConfig();
  if (!cfg) return res.status(404).send({ error: 'O login pelo Aegis está desligado.' });
  res.header('set-cookie', stateCookie(cfg, '', 0));
  const q = req.query ?? {};
  try {
    const r = await finishLogin(cfg, { code: q.code, state: q.state, iss: q.iss, cookieState: cookieValue(req) });
    if (!r.permissions.includes('panel.view')) throw new AegisError('no_access', r.email ?? r.sub);
    const user = (await accountOf(r)) ?? (cfg.only ? await createAccount(r) : null);
    if (!user) throw new AegisError('no_account', r.email ?? r.sub);
    if (user.disabledAt) throw new AegisError('disabled', user.username);
    const { token } = await createSession(user.id, new Date(), { permissions: r.permissions, orgId: r.orgId });
    auditReq(req, 'auth.login', { actor: user.username, details: { panel: true, aegis: true } });
    return res.redirect(panelUrl(cfg, { aegis_session: token }));
  } catch (err) {
    const reason = err instanceof AegisError ? err.reason : 'failed';
    logging.getLogger(`${req?.logger?.name}.aegisCallback`).warn(`login pelo Aegis recusado: ${reason} (${err.message})`);
    auditReq(req, 'auth.login', { actor: null, ok: false, details: { panel: true, aegis: true, reason } });
    return res.redirect(panelUrl(cfg, { aegis_error: reason }));
  }
}

/** O que cada aviso do Aegis fecha. Devolve quantas sessões fechou. */
async function apply(event) {
  const d = event?.data ?? {};
  if (event?.type === 'org.updated') return d.access === false ? endAegisSessions({ aegisOrgId: d.org_id }) : 0;
  if (!['member.updated', 'user.signed_out', 'user.deleted'].includes(event?.type)) return 0;
  const user = typeof d.user_id === 'string' ? await prisma.user.findUnique({ where: { aegisSub: d.user_id } }) : null;
  if (!user) return 0;
  // papéis mudaram ou o acesso caiu: as permissões da sessão ficaram velhas; a próxima entrada pelo Aegis é sem senha
  if (event.type === 'member.updated') return endAegisSessions({ userId: user.id, aegisOrgId: d.org_id });
  if (event.type === 'user.signed_out') return endAegisSessions({ userId: user.id, createdAt: { lt: new Date(Number(d.before) * 1000) } });
  const ended = await endAegisSessions({ userId: user.id });
  await prisma.user.update({ where: { id: user.id }, data: { aegisSub: null } }); // conta do Aegis apagada: desfaz a ligação
  return ended;
}

export async function aegisWebhook(req, res) {
  const secret = aegisConfig()?.webhookSecret;
  if (!secret) return res.status(404).send({ error: 'Webhook do Aegis desligado.' });
  const event = verifyWebhook(secret, req.headers, req.body ?? '');
  if (!event) return res.status(401).send({ error: 'Assinatura inválida.' });
  const ended = await apply(event);
  audit({ actorType: 'service', actor: 'aegis', action: 'auth.aegis_event', ok: true, ip: req.ip ?? null, details: { type: event.type, ended } });
  return res.status(204).send();
}
