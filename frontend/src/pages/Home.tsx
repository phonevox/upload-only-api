import type { ReactNode } from 'react'
import type { AuditEvent, CentralAlerts, RotatorConfig, RotatorStatus, RunSummary } from '../api'
import { attention } from '../attention'
import { useAuth } from '../auth'
import { can } from '../permissions'
import { describeCron } from '../cron'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { useInterval, useResource } from '../useResource'
import { ErrorState, PageHeader, Parts, Skeleton, cx } from '../ui/ui'
import { RunsTable, StatusBadge } from './runs'
import { ActionChip, who } from './Audit'

const link = 'link'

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

/** "pasta de clientes + 2 outras", "3 pastas avulsas", "nenhuma pasta" */
function folders(c: RotatorConfig) {
  const n = c.manualRotate?.length ?? 0
  if (c.clientsFolderId) return n ? `pasta de clientes + ${plural(n, 'outra', 'outras')}` : 'pasta de clientes'
  return n ? plural(n, 'pasta avulsa', 'pastas avulsas') : 'nenhuma pasta'
}

function Summary({ s, c }: { s: RotatorStatus; c: RotatorConfig | undefined }) {
  const online = s.workers.length
  const real = s.workers.filter((w) => !w.masterDryRun).length
  return (
    <div className="overflow-x-auto">
      <table className="zebra">
        <tbody>
          <Row k="workers">
            <Parts>
              <b className={cx("before:content-['['] after:content-[']']", online ? 'text-success' : 'text-danger')}>{online ? plural(online, 'online', 'online') : 'nenhum online'}</b>
              {online > 0 && real < online && <span className="text-muted">{real === 0 ? 'simulação: nada é apagado' : 'misto: alguns só simulam'}</span>}
            </Parts>
          </Row>
          <Row k="agendamento">
            <Parts>
              {!c ? '—' : c.schedulerEnabled ? describeCron(c.cronSchedule) : <span className="text-muted">desligado, só manual</span>}
              <a className={link} href={href('/settings/retention')}>alterar →</a>
            </Parts>
          </Row>
          <Row k="retenção">{c ? <Parts>{plural(c.rotatePeriodDays, 'dia', 'dias')}{folders(c)}</Parts> : '—'}</Row>
          <Row k="agora">
            {s.running ? (
              <a className={link} href={href(`/runs/${s.running.id}`)}>rodando, começou {formatRelative(s.running.startedAt)} →</a>
            ) : (
              <Parts><span className="text-muted">parado</span>{s.queued.length > 0 && <span className="text-muted">{plural(s.queued.length, 'na fila', 'na fila')}</span>}</Parts>
            )}
          </Row>
          <Row k="última execução">
            {s.lastRun ? (
              <Parts>
                {/* status, resultado e, à direita, quando (link) */}
                <StatusBadge status={s.lastRun.status} />
                {(lastRunText(s.lastRun) || s.lastRun.failureCount > 0) && (
                  <span>
                    <span className="text-muted">{lastRunText(s.lastRun)}</span>
                    {s.lastRun.failureCount > 0 && <span className="text-danger">{lastRunText(s.lastRun) ? ' · ' : ''}{plural(s.lastRun.failureCount, 'falha', 'falhas')}</span>}
                  </span>
                )}
                <a className={link} href={href(`/runs/${s.lastRun.id}`)} title={formatDateTime(s.lastRun.queuedAt)}>{formatRelative(s.lastRun.queuedAt)}</a>
              </Parts>
            ) : (
              <span className="text-muted">nenhuma ainda</span>
            )}
          </Row>
        </tbody>
      </table>
    </div>
  )
}

const H2 = ({ children, more }: { children: ReactNode; more?: string }) => (
  <header className="mb-2 flex items-baseline justify-between gap-3">
    <h2 className="text-sm font-bold"><span className="text-link">##</span> {children}</h2>
    {more && <a className={link} href={href(more)}>ver tudo →</a>}
  </header>
)

function RecentActivity() {
  const page = useResource<{ data: AuditEvent[] }>('/v1/audit?limit=5')
  if (page.error) return <ErrorState error={page.error} onRetry={page.reload} />
  if (!page.data) return <Skeleton />
  if (page.data.data.length === 0) return <p className="text-muted">Nada aconteceu ainda.</p>
  return (
    <div className="overflow-x-auto">
      <table className="zebra">
        <tbody>
          {page.data.data.map((e) => (
            <tr key={e.id}>
              <td className="w-px whitespace-nowrap text-muted" title={formatDateTime(e.at)}>{formatRelative(e.at)}</td>
              <td className="w-px whitespace-nowrap">{who(e)}</td>
              <td className="w-px whitespace-nowrap"><ActionChip action={e.action} /></td>
              <td className="max-w-72 truncate font-mono text-muted" title={e.target ?? undefined}>{e.target ?? ''}{!e.ok && <b className="ml-2 text-danger">falhou</b>}</td>
            </tr>
          ))}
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
  const runs = useResource<{ data: RunSummary[] }>(sees ? '/v1/rotator/runs?limit=5' : null)
  useInterval(() => { status.reload(); runs.reload() }, 15000)
  const alerts = useResource<CentralAlerts>(sees ? '/v1/alerts' : null)
  const warn = status.data ? attention(status.data, config.data, alerts.data) : []

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={`olá, ${user?.username ?? ''}`} />

      {/* só aparece quando algo precisa de alguém */}
      {warn.length > 0 && (
        <section aria-label="Precisa de atenção" className="flex flex-col gap-1">
          {warn.map((w) => (
            <a key={w.text} href={href(w.path)} className="group flex items-baseline gap-3 border-l-2 border-warning bg-[color-mix(in_oklab,var(--color-warning)_14%,var(--color-bg))] px-3.5 py-2.5 text-warning-ink hover:bg-hover hover:text-hover-ink">
              <b aria-hidden="true">!</b>
              <span className="flex-1">{w.text}</span>
              <span className="group-hover:underline">ver →</span>
            </a>
          ))}
        </section>
      )}

      {sees && <section>
        <H2>resumo</H2>
        {status.error ? <ErrorState error={status.error} onRetry={status.reload} /> : status.data ? <Summary s={status.data} c={config.data} /> : <Skeleton />}
      </section>}

      {sees && <section>
        <H2 more="/rotator">últimas execuções</H2>
        {runs.error ? <ErrorState error={runs.error} onRetry={runs.reload} /> : !runs.data ? <Skeleton /> : runs.data.data.length === 0 ? <p className="text-muted">Nenhuma execução ainda.</p> : <RunsTable runs={runs.data.data} />}
      </section>}

      {can(user, 'panel.audit') && <section>
        <H2 more="/audit">atividade recente</H2>
        <RecentActivity />
      </section>}
    </div>
  )
}
