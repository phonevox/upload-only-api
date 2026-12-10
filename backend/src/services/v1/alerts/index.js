import { prisma } from '../../../prisma/client.js';
import { alertsEmbed, buildAlerts, localClock } from './rules.js';

// Alertas das centrais: sem backup há muito tempo, ou enviando de mais de um IP.
// Aparecem no painel sempre; no Discord, num resumo diário, se ligado (configuração no painel).

const DEFAULTS = { discordEnabled: false, webhookUrl: null, staleEnabled: true, multiIpEnabled: true, staleHours: 48, ipWindowDays: 7, sendTime: '08:00', lastSentDay: null };

export async function getAlertConfig() {
  const row = await prisma.alertConfig.findUnique({ where: { id: 1 } });
  return row ?? prisma.alertConfig.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULTS } });
}

/** patch já validado (schemas/v1/alerts.schema.js). */
export async function updateAlertConfig(patch) {
  await getAlertConfig();
  return prisma.alertConfig.update({ where: { id: 1 }, data: patch });
}

/** O que o painel vê: o webhook nunca sai, só se ele existe. */
export const publicConfig = ({ webhookUrl, id, ...c }) => ({ ...c, webhookSet: !!webhookUrl });

/** Alertas de agora, com os limites da configuração. */
export async function computeAlerts(now = new Date(), cfg) {
  const { staleHours, ipWindowDays, staleEnabled = true, multiIpEnabled = true } = cfg ?? (await getAlertConfig());
  const since = new Date(now.getTime() - ipWindowDays * 24 * 3600_000);
  const [accounts, uploads] = await Promise.all([
    prisma.serviceAccount.findMany({ select: { name: true, displayName: true, createdAt: true, lastUsedAt: true, revokedAt: true }, orderBy: { name: 'asc' } }),
    prisma.auditEvent.findMany({ where: { action: 'upload', ok: true, actorType: 'service', at: { gte: since } }, select: { actor: true, ip: true, at: true } }),
  ]);
  const { stale, multiIp } = buildAlerts({ accounts, uploads, now, staleHours, ipWindowDays });
  // tipo desligado na configuração: não alerta (nem no painel, nem no Discord)
  return { stale: staleEnabled ? stale : [], multiIp: multiIpEnabled ? multiIp : [], staleHours, ipWindowDays };
}

async function postEmbed(webhookUrl, embed) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ embeds: [embed] }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`o Discord respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Só confere o webhook: uma mensagem curta de teste, sem os alertas. */
export const sendPing = (webhookUrl, now = new Date()) => postEmbed(webhookUrl, {
  title: 'UOE: mensagem de teste',
  description: 'Teste do webhook: se você está lendo isto, os alertas das centrais vão chegar neste canal.',
  color: 0x6bd88f,
  timestamp: now.toISOString(),
});

/** Manda o resumo para o webhook. Lança se o Discord recusar (o teste do painel mostra o motivo). */
export async function sendAlerts(webhookUrl, alerts, { now = new Date(), timezone } = {}) {
  await postEmbed(webhookUrl, alertsEmbed(alerts, { now, staleHours: alerts.staleHours, ipWindowDays: alerts.ipWindowDays, timezone }));
}

/**
 * Um passo do resumo diário (o worker chama a cada minuto). Manda no máximo uma vez por dia,
 * depois do horário configurado. Com vários workers, só quem "pega o dia" no banco manda.
 * Sem nenhum alerta, não manda nada. Devolve true se mandou.
 */
export async function dailyAlertTick(now, timezone) {
  const cfg = await getAlertConfig();
  if (!cfg.discordEnabled || !cfg.webhookUrl) return false;
  const { day, time } = localClock(now, timezone);
  if (time < cfg.sendTime || cfg.lastSentDay === day) return false;
  const { count } = await prisma.alertConfig.updateMany({
    where: { id: 1, OR: [{ lastSentDay: null }, { lastSentDay: { not: day } }] },
    data: { lastSentDay: day },
  });
  if (count !== 1) return false;
  const alerts = await computeAlerts(now, cfg);
  if (!alerts.stale.length && !alerts.multiIp.length) return false;
  await sendAlerts(cfg.webhookUrl, alerts, { now, timezone });
  return true;
}
