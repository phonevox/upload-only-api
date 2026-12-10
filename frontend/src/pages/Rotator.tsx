import { useAuth } from '../auth'
import { can } from '../permissions'
import { useState } from 'react'
import { api, ApiError, errorText, type RotatorStatus, type RunSummary } from '../api'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { useInterval, useResource } from '../useResource'
import { describeCron } from '../cron'
import { Alert, Badge, Button, Card, Checkbox, Dialog, Empty, ErrorState, PageHeader, PullToRefresh, RefreshButton, Skeleton, useToast, Parts, cx } from '../ui/ui'
import { IconPlay } from '../ui/icons'
import { DryRunBadge, RunsTable, sourceLabel, StatusBadge } from './runs'

const PAGE = 20

export function RotatorPage() {
  const status = useResource<RotatorStatus>('/v1/rotator/status')
  const [limit, setLimit] = useState(PAGE)
  const runs = useResource<{ data: RunSummary[] }>(`/v1/rotator/runs?limit=${limit}`)
  const [runOpen, setRunOpen] = useState(false)

  const active = !!status.data && (status.data.running !== null || status.data.queued.length > 0)
  // revalidação em segundo plano: rápida enquanto há execução, lenta no resto
  useInterval(() => {
    void status.reload({ silent: true })
    void runs.reload({ silent: true })
  }, active ? 4000 : 30000)

  const refresh = () => Promise.all([status.reload(), runs.reload()])
  const canRun = can(useAuth().user, 'panel.operate')

  return (
    <PullToRefresh onRefresh={refresh}>
      <PageHeader
        title="Rotator de backups"
        description="apaga do drive os backups das centrais que passaram do período de retenção."
        actions={
          <>
            <RefreshButton onClick={() => void refresh()} pending={status.loading || runs.loading} />
            <Button variant="primary" onClick={() => setRunOpen(true)} disabled={!status.data || !canRun} title={canRun ? undefined : 'Você não tem permissão para rodar o rotator.'}>
              <IconPlay /> Executar agora
            </Button>
          </>
        }
      />

      {status.loading ? <Skeleton rows={2} /> : status.error ? <ErrorState error={status.error} onRetry={() => void status.reload()} /> : status.data && <StatusPanel s={status.data} />}

      <Card title="Histórico" className="mt-8">
        <div>
          {runs.loading && !runs.data ? (
            <Skeleton />
          ) : runs.error ? (
            <ErrorState error={runs.error} onRetry={() => void runs.reload()} />
          ) : !runs.data?.data.length ? (
            <Empty title="Nenhuma execução ainda">
              As execuções agendadas e as disparadas em “Executar agora” aparecem aqui.
            </Empty>
          ) : (
            <>
              <RunsTable runs={runs.data.data} />
              {runs.data.data.length >= limit && (
                <div className="mt-2 flex justify-end">
                  <Button variant="ghost" pending={runs.loading} onClick={() => setLimit((l) => Math.min(l + PAGE, 100))} disabled={limit >= 100}>
                    {limit >= 100 ? 'Mostrando as 100 mais recentes' : 'Carregar mais'}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Card>

      <RunDialog
        open={runOpen}
        onClose={() => setRunOpen(false)}
        status={status.data}
        onQueued={() => {
          setRunOpen(false)
          void status.reload({ silent: true })
          void runs.reload({ silent: true })
        }}
      />
    </PullToRefresh>
  )
}

function StatusPanel({ s }: { s: RotatorStatus }) {
  const online = s.workers.length
  const realDelete = s.workers.filter((w) => !w.masterDryRun)
  const schedules = [...new Set(s.workers.map((w) => w.cronSchedule))]
  const link = 'link'

  return (
    <div className="flex flex-col gap-3">
      {online === 0 && (
        <Alert tone="danger">
          <b>Nenhum worker está online</b>, então as execuções esperam na fila até um subir (com APP_MODE=all ou worker).
        </Alert>
      )}
      <div className="overflow-x-auto">
        <table className="zebra">
          <tbody>
            <tr>
              <td className="w-48 text-muted">workers online</td>
              <td>
                <Parts>
                  <b className={cx("before:content-['['] after:content-[']']", online ? 'text-success' : 'text-danger')}>{online}</b>
                  {online > 0 && <span className="text-muted" title={s.workers.map((w) => w.id).join('\n')}>{s.workers.map((w) => w.id).join(', ')}</span>}
                </Parts>
              </td>
            </tr>
            <tr>
              <td className="text-muted">modo</td>
              <td>
                {/* só a simulação se destaca; apagar de verdade é o esperado */}
                {online === 0 ? '—' : realDelete.length === 0 ? (
                  <Parts><Badge tone="warning">Simulação</Badge><span className="text-muted">O ROTATOR_DRY_RUN está ligado, então nada é apagado.</span></Parts>
                ) : realDelete.length === online ? 'normal' : (
                  <Parts><Badge tone="warning">Misto</Badge><span className="text-muted">{plural(online - realDelete.length, 'worker só simula', 'workers só simulam')}; os outros apagam de verdade.</span></Parts>
                )}
              </td>
            </tr>
            <tr>
              <td className="text-muted">agendamento</td>
              <td>
                <Parts>
                  <span title={schedules[0] ?? undefined}>{online === 0 ? '—' : schedules.length === 1 ? (schedules[0] ? describeCron(schedules[0]) : 'desligado') : 'sincronizando…'}</span>
                  <a className={link} href={href('/settings/retention')}>alterar →</a>
                </Parts>
              </td>
            </tr>
            {s.running && (
              <tr>
                <td className="text-muted">agora</td>
                <td role="status">
                  <Parts>
                    <span className="inline-flex items-baseline gap-2">
                      <DryRunBadge run={s.running} />
                      <span className="bg-accent px-1.5 text-xs font-bold text-accent-ink uppercase">Rodando<span className="animate-pulse">_</span></span>
                    </span>
                    <a className={link} href={href(`/runs/${s.running.id}`)}>{sourceLabel(s.running.source).toLowerCase()}, começou {formatRelative(s.running.startedAt)} →</a>
                    <span className="text-muted">em {s.running.workerId}</span>
                  </Parts>
                </td>
              </tr>
            )}
            {s.queued.map((q) => (
              <tr key={q.id}>
                <td className="text-muted">na fila</td>
                <td><Parts><StatusBadge status="queued" /><span>{sourceLabel(q.source).toLowerCase()}, desde {formatRelative(q.queuedAt)}</span></Parts></td>
              </tr>
            ))}
            {s.lastRun && !s.running && (
              <tr>
                <td className="text-muted">última execução</td>
                <td>
                  <Parts>
                    <StatusBadge status={s.lastRun.status} />
                    <a className={link} href={href(`/runs/${s.lastRun.id}`)}>{formatDateTime(s.lastRun.finishedAt ?? s.lastRun.queuedAt)}</a>
                  </Parts>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function RunDialog({ open, onClose, status, onQueued }: { open: boolean; onClose: () => void; status?: RotatorStatus; onQueued: () => void }) {
  const toast = useToast()
  const [dryRun, setDryRun] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const realDelete = status?.workers.some((w) => !w.masterDryRun) ?? false

  async function submit() {
    setPending(true)
    setError(null)
    try {
      const res = await api<{ runId: string; workersOnline: number }>(`/v1/rotator/runs${dryRun ? '?dryRun=true' : ''}`, { method: 'POST' })
      // com worker: só informa; sem worker: aviso, porque ela fica parada na fila
      if (res.workersOnline > 0) toast('A execução entrou na fila.', 'info', 'Começa em instantes.')
      else toast('A execução entrou na fila.', 'warning', 'Nenhum worker está online para rodar; ela espera até um subir.')
      onQueued()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Já tem uma execução na fila ou rodando; espere ela terminar para pedir outra.' : errorText(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Executar rotação agora"
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant={!dryRun && realDelete ? 'danger' : 'primary'} pending={pending} onClick={() => void submit()}>{dryRun ? 'Simular' : 'Executar'}</Button></>}
    >
      <div className="flex flex-col gap-3 text-sm">
        <Checkbox checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} label="Só simular" help="Lista o que seria apagado, sem apagar nada." />
        {!dryRun && (realDelete
          ? <Alert tone="danger">Pelo menos um worker está com a exclusão real ligada, então os arquivos vencidos serão <b>apagados de vez</b> do Drive.</Alert>
          : <Alert>Todos os workers estão com o ROTATOR_DRY_RUN ligado, então nada será apagado de qualquer jeito.</Alert>)}
        {error && <p role="alert" className="text-danger">{error}</p>}
        {status?.workers.length === 0 && <Badge tone="danger">Nenhum worker online</Badge>}
      </div>
    </Dialog>
  )
}
