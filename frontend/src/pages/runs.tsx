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

/** Linha da tabela zebrada de execuções (dentro de <table className="zebra">, ver RunsTable). */
export function RunRow({ run }: { run: RunSummary }) {
  const finished = run.status === 'completed'
  return (
    // linha inteira clicável: o link "ver" se estica por cima da linha (after:absolute inset-0)
    <tr className="relative cursor-pointer">
      <td className="whitespace-nowrap"><span className="flex gap-2"><StatusBadge status={run.status} /><DryRunBadge run={run} /></span></td>
      <td className="whitespace-nowrap" title={formatDateTime(run.queuedAt)}>{formatRelative(run.queuedAt)}</td>
      <td className="text-muted">{sourceLabel(run.source).toLowerCase()}</td>
      <td className="text-right whitespace-nowrap">
        {finished && (
          <>
            {plural(run.rotables, 'pasta', 'pastas')} · {run.dryRun ? plural(run.expiredCount, 'vencido', 'vencidos') : plural(run.deletedCount, 'apagado', 'apagados')}
            {run.failureCount > 0 && <span className="text-danger"> · {plural(run.failureCount, 'falha', 'falhas')}</span>}
          </>
        )}
        {run.error && <span className="block max-w-64 truncate text-xs text-danger" title={run.error}>{run.error}</span>}
      </td>
      <td className="w-px text-right"><a className="whitespace-nowrap text-link after:absolute after:inset-0 hover:bg-hover hover:text-hover-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent" href={href(`/runs/${run.id}`)} aria-label={`Ver execução de ${formatDateTime(run.queuedAt)}`}>ver →</a></td>
    </tr>
  )
}

export function RunsTable({ runs }: { runs: RunSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="zebra">
        <thead><tr><th>status</th><th>quando</th><th>origem</th><th className="text-right">resultado</th><th><span className="sr-only">abrir</span></th></tr></thead>
        <tbody>{runs.map((r) => <RunRow key={r.id} run={r} />)}</tbody>
      </table>
    </div>
  )
}
