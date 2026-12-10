// Peças de execução compartilhadas entre a lista e o detalhe.
import type { RunStatus, RunSummary } from '../api'
import { formatDateTime, formatRelative, plural } from '../format'
import { href } from '../router'
import { useState } from 'react'
import { nextSort, sortRows, type Sort } from '../sorting'
import { Badge, SortTh } from '../ui/ui'

const STATUS: Record<RunStatus, { label: string; tone: 'neutral' | 'accent' | 'success' | 'caution' | 'danger' }> = {
  queued: { label: 'Na fila', tone: 'neutral' },
  running: { label: 'Rodando', tone: 'accent' },
  completed: { label: 'Concluída', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' },
  interrupted: { label: 'Interrompida', tone: 'caution' },
}

export const StatusBadge = ({ status }: { status: RunStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>

/** Só a simulação ganha selo: apagar de verdade é o normal. Antes de começar, só existe o pedido. */
export function DryRunBadge({ run }: { run: RunSummary }) {
  if (run.dryRun === true) return <Badge tone="warning">Simulação</Badge>
  return run.requestedDryRun ? <Badge>Simulação pedida</Badge> : null
}

export const sourceLabel = (s: RunSummary['source']) => (s === 'cron' ? 'Agendada' : 'Manual')

/** Linha da tabela zebrada de execuções (dentro de <table className="zebra">, ver RunsTable). */
export function RunRow({ run }: { run: RunSummary }) {
  const finished = run.status === 'completed'
  return (
    // linha inteira clicável: o link "ver" se estica por cima da linha (after:absolute inset-0)
    <tr className="relative cursor-pointer">
      <td className="whitespace-nowrap"><span className="flex gap-2"><DryRunBadge run={run} /><StatusBadge status={run.status} /></span></td>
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
      <td className="w-px text-right"><a className="link whitespace-nowrap after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-accent" href={href(`/runs/${run.id}`)} aria-label={`Ver execução de ${formatDateTime(run.queuedAt)}`}>ver →</a></td>
    </tr>
  )
}

type Col = 'status' | 'at' | 'source' | 'result'
// status agrupa: o que falhou ou parou primeiro no crescente
const STATUS_ORDER: Record<RunStatus, number> = { failed: 0, interrupted: 1, running: 2, queued: 3, completed: 4 }
const BY: Record<Col, (r: RunSummary) => string | number | null> = {
  status: (r) => STATUS_ORDER[r.status],
  at: (r) => Date.parse(r.queuedAt),
  source: (r) => sourceLabel(r.source),
  // apagados (ou vencidos, na simulação); falhas pesam mais que tudo
  result: (r) => (r.status === 'completed' ? r.failureCount * 1e6 + (r.dryRun ? r.expiredCount : r.deletedCount) : null),
}

export function RunsTable({ runs }: { runs: RunSummary[] }) {
  const INITIAL: Sort<Col> = { key: 'at', dir: 'desc' }
  const [sort, setSort] = useState(INITIAL)
  const onSort = (k: Col) => setSort((s) => nextSort(s, k, k === 'at' || k === 'result' ? 'desc' : 'asc', INITIAL))
  const rows = sortRows(runs, BY[sort.key], sort.dir, (r) => -Date.parse(r.queuedAt))
  return (
    <div className="overflow-x-auto">
      <table className="zebra">
        <thead><tr>
          <SortTh k="status" label="status" sort={sort} onSort={onSort} />
          <SortTh k="at" label="quando" sort={sort} onSort={onSort} />
          <SortTh k="source" label="origem" sort={sort} onSort={onSort} />
          <SortTh k="result" label="resultado" sort={sort} onSort={onSort} className="text-right" />
          <th><span className="sr-only">abrir</span></th>
        </tr></thead>
        <tbody>{rows.map((r) => <RunRow key={r.id} run={r} />)}</tbody>
      </table>
    </div>
  )
}
