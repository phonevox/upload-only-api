import { audit } from './index.js';

/** Quem fez, a partir da requisição: pessoa, conta de serviço ou ninguém (não autenticado). */
export function actorOf(req) {
  const u = req.user;
  return { actorType: u?.kind === 'service' || u?.kind === 'provisioner' ? 'service' : 'user', actor: u?.username ?? null, ip: req.ip ?? null };
}

/** audit() com o ator e o IP da requisição. Não precisa de await. */
export const auditReq = (req, action, { target = null, ok = true, details = null, actor } = {}) =>
  audit({ ...actorOf(req), ...(actor !== undefined && { actor }), action, target, ok, details });

/** { campo: { from, to } } só do que mudou; senha nunca aparece, só "alterada". */
export function diff(before, patch) {
  const changes = {};
  for (const [k, to] of Object.entries(patch)) {
    if (k === 'password') { changes.password = 'alterada'; continue; }
    const from = before?.[k] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[k] = { from, to };
  }
  return changes;
}
