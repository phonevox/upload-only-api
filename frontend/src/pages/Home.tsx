import type { ReactNode } from 'react'
import type { RotatorConfig, RotatorStatus, RunSummary } from '../api'
import { useAuth } from '../auth'
import { can, type Permission } from '../permissions'
import { describeCron } from '../cron'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { useInterval, useResource } from '../useResource'
import { ErrorState, PageHeader, Skeleton } from '../ui/ui'
import { StatusBadge } from './runs'

const link = 'link'

const SHORTCUTS: { path: string; label: string; what: string; needs?: Permission }[] = [
  { path: '/rotator', label: 'rotator', what: 'executar agora, status dos workers e histórico', needs: 'panel.view' },
  { path: '/contas/usuarios', label: 'usuários', what: 'quem entra no painel e na API, com permissões e pasta', needs: 'users.list' },
  { path: '/contas/centrais', label: 'centrais', what: 'as contas que as centrais usam para mandar backup', needs: 'panel.view' },
  { path: '/auditoria', label: 'auditoria', what: 'tudo o que aconteceu, com filtro de falhas', needs: 'panel.audit' },
  { path: '/config/retencao', label: 'retenção', what: 'por quanto tempo os backups das centrais ficam, e quando rotacionar', needs: 'panel.view' },
  { path: '/config/aparencia', label: 'aparência', what: 'suas cores e o modo escuro/claro' },
]

const Row = ({ k, children }: { k: string; children: ReactNode }) => (
  <tr>
    <td className="w-48 text-muted">{k}</td>
    <td>{children}</td>
  </tr>
)

function lastRunText(r: RunSummary) {
  if (r.status !== 'completed') return null
  return `${plural(r.rotables, 'pasta', 'pastas')} · ${r.dryRun ? plural(r.expiredCount, 'vencido', 'vencidos') : plural(r.deletedCount, 'apagado', 'apagados')}`
}

function Summary({ s, c }: { s: RotatorStatus; c: RotatorConfig | undefined }) {
  const online = s.workers.length
  const real = s.workers.filter((w) => !w.masterDryRun).length
  return (
    <div className="overflow-x-auto">
      <table className="zebra">
        <tbody>
          <Row k="workers">
            <b className={online ? 'text-success' : 'text-danger'}>{online ? plural(online, 'online', 'online') : 'nenhum online'}</b>
            {online > 0 && <span className="ml-3 text-muted">{real === 0 ? 'simulação: nada é apagado' : real === online ? 'exclusão real' : 'misto'}</span>}
          </Row>
          <Row k="agendamento">
            {!c ? '—' : c.schedulerEnabled ? describeCron(c.cronSchedule) : <span className="text-muted">desligado, só manual</span>}{' '}
            <a className={link} href={href('/config/retencao')}>alterar →</a>
          </Row>
          <Row k="retenção">{c ? `${plural(c.rotatePeriodDays, 'dia', 'dias')}${c.clientsFolderId ? '' : ' · sem pasta de clientes configurada'}` : '—'}</Row>
          <Row k="agora">
            {s.running ? (
              <a className={link} href={href(`/runs/${s.running.id}`)}>rodando, começou {formatRelative(s.running.startedAt)} →</a>
            ) : (
              <span className="text-muted">parado{s.queued.length > 0 && ` · ${plural(s.queued.length, 'na fila', 'na fila')}`}</span>
            )}
          </Row>
          <Row k="última execução">
            {s.lastRun ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                {/* só o texto é link, com o mesmo hover dos outros; o selo fica de fora */}
                <a className={link} href={href(`/runs/${s.lastRun.id}`)} title={formatDateTime(s.lastRun.queuedAt)}>{formatRelative(s.lastRun.queuedAt)} →</a>
                <StatusBadge status={s.lastRun.status} />
                {lastRunText(s.lastRun) && <span className="text-muted">{lastRunText(s.lastRun)}</span>}
                {s.lastRun.failureCount > 0 && <span className="text-danger">{plural(s.lastRun.failureCount, 'falha', 'falhas')}</span>}
              </span>
            ) : (
              <span className="text-muted">nenhuma ainda</span>
            )}
          </Row>
        </tbody>
      </table>
    </div>
  )
}

export function HomePage() {
  const { user } = useAuth()
  const sees = can(user, 'panel.view')
  const status = useResource<RotatorStatus>(sees ? '/v1/rotator/status' : null)
  const config = useResource<RotatorConfig>(sees ? '/v1/rotator/config' : null)
  useInterval(() => status.reload(), 15000)

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={`olá, ${user?.username ?? ''}`} description={user?.role === 'superadmin' ? 'Você entrou como superadmin.' : user?.custom ? 'Você entrou com permissões personalizadas.' : `Você entrou como ${user?.role}.`} />

      {sees && <section>
        <h2 className="mb-2 text-sm font-bold"><span className="text-link">##</span> resumo</h2>
        {status.error ? <ErrorState error={status.error} onRetry={status.reload} /> : status.data ? <Summary s={status.data} c={config.data} /> : <Skeleton />}
      </section>}

      <section>
        <h2 className="mb-2 text-sm font-bold"><span className="text-link">##</span> atalhos</h2>
        <ul className="[&>li:nth-child(even)]:bg-surface-2 [&>li:nth-child(odd)]:bg-surface">
          {SHORTCUTS.filter((s) => !s.needs || can(user, s.needs)).map((s) => (
            <li key={s.path}>
              <a href={href(s.path)} className="group flex flex-wrap gap-x-4 px-3.5 py-2.5 hover:bg-hover hover:text-hover-ink">
                <span className="w-28 text-link group-hover:text-hover-ink group-hover:underline">{s.label} →</span>
                <span className="text-muted group-hover:text-hover-ink">{s.what}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
