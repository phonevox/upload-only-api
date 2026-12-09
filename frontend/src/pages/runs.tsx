// Peças de execução compartilhadas entre a lista e o detalhe.
import type { RunStatus, RunSummary } from '../api'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { Badge } from '../ui/ui'

const STATUS: Record<RunStatus, { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }> = {
  queued: { label: 'Na fila', tone: 'neutral' },
  running: { label: 'Rodando', tone: 'accent' },
  completed: { label: 'Concluída', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' },
  interrupted: { label: 'Interrompida', tone: 'warning' },
}

export const StatusBadge = ({ status }: { status: RunStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>

/** Dry-run efetivo (decidido pelo worker). Antes de começar, só existe o pedido. */
export function DryRunBadge({ run }: { run: RunSummary }) {
  if (run.dryRun === true) return <Badge tone="warning">Simulação</Badge>
  if (run.dryRun === false) return <Badge tone="danger">Exclusão real</Badge>
  return run.requestedDryRun ? <Badge>Simulação pedida</Badge> : null
}

export const sourceLabel = (s: RunSummary['source']) => (s === 'cron' ? 'Agendada' : 'Manual')

export function RunRow({ run }: { run: RunSummary }) {
  const finished = run.status === 'completed'
  return (
    <li>
      <a href={href(`/runs/${run.id}`)} className="flex flex-col gap-2 px-4 py-3 hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:w-64 sm:flex-none">
          <StatusBadge status={run.status} />
          <DryRunBadge run={run} />
        </div>
        <div className="min-w-0 flex-1 text-sm">
          <span title={formatDateTime(run.queuedAt)}>{formatRelative(run.queuedAt)}</span>
          <span className="text-muted"> · {sourceLabel(run.source)}</span>
          {run.error && <p className="truncate text-xs text-danger" title={run.error}>{run.error}</p>}
        </div>
        {finished && (
          <dl className="flex shrink-0 gap-4 text-xs text-muted">
            <div><dt className="sr-only">Pastas</dt><dd>{plural(run.rotables, 'pasta', 'pastas')}</dd></div>
            <div><dt className="sr-only">Apagados</dt><dd>{run.dryRun ? plural(run.expiredCount, 'vencido', 'vencidos') : plural(run.deletedCount, 'apagado', 'apagados')}</dd></div>
            {run.failureCount > 0 && <div><dt className="sr-only">Falhas</dt><dd className="text-danger">{plural(run.failureCount, 'falha', 'falhas')}</dd></div>}
          </dl>
        )}
      </a>
    </li>
  )
}
