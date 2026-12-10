import type { CentralAlerts, RotatorConfig, RotatorStatus } from './api'
import { plural } from './format'

export type Attention = { text: string; path: string }

/** O que precisa de alguém agora, para o topo do index. Lista vazia: nada a avisar (e nada aparece). */
export function attention(s: RotatorStatus, c: RotatorConfig | undefined, alerts?: CentralAlerts): Attention[] {
  const out: Attention[] = []
  if (s.workers.length === 0) out.push({ text: 'Nenhum worker está online, então nenhuma rotação roda.', path: '/rotator' })
  if (c && !c.clientsFolderId && (c.manualRotate?.length ?? 0) === 0) out.push({ text: 'Nenhuma pasta está configurada, então a rotação não tem o que limpar.', path: '/settings/retention' })
  const r = s.lastRun
  if (r?.status === 'failed') out.push({ text: 'A última execução falhou.', path: `/runs/${r.id}` })
  else if (r && r.failureCount > 0) out.push({ text: `A última execução terminou com ${plural(r.failureCount, 'falha', 'falhas')}.`, path: `/runs/${r.id}` })
  if (alerts?.stale.length) {
    const n = alerts.stale.length
    out.push({ text: `${plural(n, 'central está', 'centrais estão')} sem backup há mais de ${alerts.staleHours} h.`, path: '/accounts/centrals' })
  }
  if (alerts?.multiIp.length) {
    out.push({ text: `${plural(alerts.multiIp.length, 'central enviou', 'centrais enviaram')} de mais de um IP nos últimos ${alerts.ipWindowDays} dias.`, path: '/accounts/centrals' })
  }
  return out
}
