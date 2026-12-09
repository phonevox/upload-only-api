import { useState } from 'react'
import { api, ApiError, errorText, type RotatorStatus, type RunSummary } from '../api'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { useInterval, useResource } from '../useResource'
import { Alert, Badge, Button, Card, Checkbox, Dialog, Empty, ErrorState, PageHeader, PullToRefresh, RefreshButton, Skeleton, useToast } from '../ui/ui'
import { IconPlay } from '../ui/icons'
import { DryRunBadge, RunRow, sourceLabel, StatusBadge } from './runs'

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

  return (
    <PullToRefresh onRefresh={refresh}>
      <PageHeader
        title="Rotator de backups"
        description="Limpa backups antigos das pastas de configuração no Google Drive."
        actions={
          <>
            <RefreshButton onClick={() => void refresh()} pending={status.loading || runs.loading} />
            <Button variant="primary" onClick={() => setRunOpen(true)} disabled={!status.data}>
              <IconPlay /> Executar agora
            </Button>
          </>
        }
      />

      {status.loading ? <Skeleton rows={2} /> : status.error ? <ErrorState error={status.error} onRetry={() => void status.reload()} /> : status.data && <StatusPanel s={status.data} />}

      <Card title="Histórico" className="mt-5">
        <div className="-m-4">
          {runs.loading && !runs.data ? (
            <div className="p-4"><Skeleton /></div>
          ) : runs.error ? (
            <ErrorState error={runs.error} onRetry={() => void runs.reload()} />
          ) : !runs.data?.data.length ? (
            <Empty title="Nenhuma execução ainda">
              As execuções agendadas e as disparadas em “Executar agora” aparecem aqui.
            </Empty>
          ) : (
            <>
              <ul className="divide-y divide-line">{runs.data.data.map((r) => <RunRow key={r.id} run={r} />)}</ul>
              {runs.data.data.length >= limit && (
                <div className="border-t border-line p-3 text-center">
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

  return (
    <div className="flex flex-col gap-3">
      {online === 0 && (
        <Alert tone="danger">
          <b>Nenhum worker online.</b> Execuções ficam na fila até um worker subir (APP_MODE=all ou worker).
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Workers online" value={String(online)}>
          {online > 0 && <p className="truncate" title={s.workers.map((w) => w.id).join('\n')}>{s.workers.map((w) => w.id).join(', ')}</p>}
        </Stat>
        <Stat
          label="Modo"
          value={online === 0 ? '—' : realDelete.length === 0 ? 'Simulação' : realDelete.length === online ? 'Exclusão real' : 'Misto'}
          tone={online === 0 ? undefined : realDelete.length === 0 ? 'warning' : 'danger'}
        >
          <p>{realDelete.length === 0 ? 'ROTATOR_DRY_RUN ligado: nada é apagado.' : `${plural(realDelete.length, 'worker apaga', 'workers apagam')} de verdade.`}</p>
        </Stat>
        <Stat label="Agendamento" value={online === 0 ? '—' : schedules.length === 1 ? (schedules[0] ?? 'Desligado') : 'Sincronizando…'} mono={!!schedules[0]}>
          <p><a className="text-accent hover:underline" href={href('/config')}>Alterar na configuração</a></p>
        </Stat>
      </div>

      {(s.running || s.queued.length > 0) && (
        <Card>
          <div role="status" className="flex flex-col gap-2 text-sm">
            {s.running && (
              <a href={href(`/runs/${s.running.id}`)} className="flex flex-wrap items-center gap-2 hover:underline">
                <StatusBadge status="running" /> <DryRunBadge run={s.running} />
                <span>{sourceLabel(s.running.source)}, começou {formatRelative(s.running.startedAt)}</span>
                <span className="text-muted">em {s.running.workerId}</span>
              </a>
            )}
            {s.queued.map((q) => (
              <span key={q.id} className="flex flex-wrap items-center gap-2"><StatusBadge status="queued" /> {sourceLabel(q.source)}, desde {formatRelative(q.queuedAt)}</span>
            ))}
          </div>
        </Card>
      )}

      {s.lastRun && !s.running && (
        <p className="text-sm text-muted">
          Última execução: <a className="text-accent hover:underline" href={href(`/runs/${s.lastRun.id}`)}>{formatDateTime(s.lastRun.finishedAt ?? s.lastRun.queuedAt)}</a>{' '}
          <StatusBadge status={s.lastRun.status} />
        </p>
      )}
    </div>
  )
}

function Stat({ label, value, tone, mono, children }: { label: string; value: string; tone?: 'warning' | 'danger'; mono?: boolean; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 truncate text-lg font-semibold ${tone === 'warning' ? 'text-warning' : tone === 'danger' ? 'text-danger' : ''} ${mono ? 'font-mono' : ''}`}>{value}</p>
      <div className="mt-1 text-xs text-muted">{children}</div>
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
      toast(res.workersOnline > 0 ? 'Execução enfileirada.' : 'Execução enfileirada, mas nenhum worker está online.')
      onQueued()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Já existe uma execução na fila ou rodando. Espere ela terminar.' : errorText(err))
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
        <Checkbox checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} label="Só simular" hint="Lista o que seria apagado, sem apagar nada." />
        {!dryRun && (realDelete
          ? <Alert tone="danger">Há worker com exclusão real ligada. Arquivos vencidos serão <b>apagados permanentemente</b> do Drive.</Alert>
          : <Alert>Todos os workers estão com ROTATOR_DRY_RUN ligado: mesmo assim nada será apagado.</Alert>)}
        {error && <p role="alert" className="text-danger">{error}</p>}
        {status?.workers.length === 0 && <Badge tone="danger">Nenhum worker online</Badge>}
      </div>
    </Dialog>
  )
}
