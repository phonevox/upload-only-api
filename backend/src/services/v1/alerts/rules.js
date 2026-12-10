// Regras dos alertas de central (puras: sem banco nem rede, para testar).

const HOUR = 3600_000;

/** IP interno (rede privada, loopback, IPv6 local) ou ausente: não conta como "lugar" de onde a central envia. */
export function isPrivateIp(ip) {
  if (!ip) return true;
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const m = v4.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  const low = ip.toLowerCase();
  return low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
}

/**
 * accounts: centrais ({ name, displayName, createdAt, lastUsedAt, revokedAt }).
 * uploads: uploads com sucesso de centrais ({ actor: 'svc:<nome>', ip, at }).
 * - sem backup: central ativa que já enviou e cujo último backup passou de staleHours (quem nunca enviou fica de fora);
 * - mais de um IP: central ativa que enviou de 2+ IPs públicos nos últimos ipWindowDays.
 */
export function buildAlerts({ accounts, uploads, now, staleHours, ipWindowDays }) {
  const active = accounts.filter((a) => !a.revokedAt);
  const staleLimit = now.getTime() - staleHours * HOUR;
  const stale = active
    .filter((a) => a.lastUsedAt && new Date(a.lastUsedAt).getTime() < staleLimit)
    .map((a) => ({ name: a.name, displayName: a.displayName ?? null, lastUsedAt: a.lastUsedAt, never: false }));

  const since = now.getTime() - ipWindowDays * 24 * HOUR;
  const ipsBy = new Map();
  for (const u of uploads) {
    if (new Date(u.at).getTime() < since || isPrivateIp(u.ip) || !u.actor?.startsWith('svc:')) continue;
    const name = u.actor.slice(4);
    if (!ipsBy.has(name)) ipsBy.set(name, new Set());
    ipsBy.get(name).add(u.ip.startsWith('::ffff:') ? u.ip.slice(7) : u.ip);
  }
  const multiIp = active
    .filter((a) => (ipsBy.get(a.name)?.size ?? 0) > 1)
    .map((a) => ({ name: a.name, displayName: a.displayName ?? null, ips: [...ipsBy.get(a.name)].sort() }));

  return { stale, multiIp };
}

/** Dia (AAAA-MM-DD) e hora (HH:MM) no fuso dado: o resumo diário sai no horário local. */
export function localClock(now, timezone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const label = (c) => (c.displayName ? `${c.displayName} (${c.name})` : c.name);
const ago = (date, now) => {
  const hours = Math.round((now.getTime() - new Date(date).getTime()) / HOUR);
  return hours >= 48 ? `há ${Math.round(hours / 24)} dias` : `há ${hours} h`;
};
// o Discord corta campo em 1024 caracteres: lista até onde cabe e diz quantas ficaram de fora
function list(lines) {
  const out = [];
  let size = 0;
  for (const [i, line] of lines.entries()) {
    if (size + line.length + 1 > 950) { out.push(`… e mais ${lines.length - i}`); break; }
    out.push(line);
    size += line.length + 1;
  }
  return out.join('\n');
}

/** Embed do resumo para o Discord. */
export function alertsEmbed({ stale, multiIp }, { now, staleHours, ipWindowDays }) {
  const fields = [];
  if (stale.length) fields.push({
    name: `Sem backup há mais de ${staleHours} h (${stale.length})`,
    value: list(stale.map((s) => `• ${label(s)}: ${s.never ? 'nunca enviou' : `último ${ago(s.lastUsedAt, now)}`}`)),
  });
  if (multiIp.length) fields.push({
    name: `Enviando de mais de um IP nos últimos ${ipWindowDays} dias (${multiIp.length})`,
    value: list(multiIp.map((m) => `• ${label(m)}: ${m.ips.join(', ')}`)),
  });
  return {
    title: 'UOE: alertas das centrais',
    color: fields.length ? 0xf2d36b : 0x6bd88f,
    description: fields.length ? 'Centrais que precisam de atenção.' : 'Nenhum alerta: todas as centrais estão enviando backup normalmente.',
    fields,
    timestamp: now.toISOString(),
  };
}
