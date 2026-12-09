import { workerSilent } from '../runStale'
import { useMemo, useState } from 'react'
import type { FolderSummary, RunDetail } from '../api'
import { formatDateTime, formatDuration, plural } from '../format'
import { href } from '../router'
import { useInterval, useResource } from '../useResource'
import { Alert, Badge, Card, Empty, ErrorState, Input, PageHeader, PullToRefresh, RefreshButton, Select, Skeleton } from '../ui/ui'
import { DryRunBadge, sourceLabel, StatusBadge } from './runs'

type Health = 'anchored' | 'excess' | 'starting' | 'healthy'
// mesma regra do backend (rotation.js > classifyFolder)
function classify(f: FolderSummary): Health {
  if (f.anchored) return 'anchored'
  if (f.active > f.expectedCount) return 'excess'
  if (f.active < f.expectedCount) return 'starting'
  return 'healthy'
}
const HEALTH: Record<Health, { label: string; tone: 'danger' | 'warning' | 'neutral' | 'success'; order: number }> = {
  anchored: { label: 'Ancorada', tone: 'danger', order: 0 },
  excess: { label: 'Acima do esperado', tone: 'warning', order: 1 },
  starting: { label: 'Abaixo do esperado', tone: 'neutral', order: 2 },
  healthy: { label: 'Saudável', tone: 'success', order: 3 },
}

export function RunPage({ id }: { id: string }) {
  const run = useResource<RunDetail>(`/v1/rotator/runs/${encodeURIComponent(id)}`)
  const live = run.data?.status === 'queued' || run.data?.status === 'running'
  useInterval(() => void run.reload({ silent: true }), live ? 4000 : null)

  const back = <a href={href('/rotator')} className="mb-4 inline-flex text-sm link">← rotator</a>

  if (run.loading) return <>{back}<Skeleton rows={4} /></>
  if (run.error || !run.data) return <>{back}<ErrorState error={run.error ?? 'Execução não encontrada.'} onRetry={() => void run.reload()} /></>
  const r = run.data

  return (
    <PullToRefresh onRefresh={() => run.reload()}>
      {back}
      <PageHeader
        title={`Execução ${sourceLabel(r.source).toLowerCase()}`}
        description={<span className="font-mono text-xs [overflow-wrap:anywhere]">{r.id}</span>}
        actions={<RefreshButton onClick={() => void run.reload()} />}
        below={<div className="flex flex-wrap gap-2"><StatusBadge status={r.status} /><DryRunBadge run={r} /></div>}
      />

      <div className="mb-8 overflow-x-auto">
        <table className="zebra">
          <tbody>
            <Item label="enfileirada">{formatDateTime(r.queuedAt)}</Item>
            <Item label="duração">{r.status === 'running' ? 'rodando…' : formatDuration(r.startedAt, r.finishedAt)}</Item>
            <Item label="pastas">{r.rotables}</Item>
            <Item label={r.dryRun ? 'seriam apagados' : 'apagados'}>{r.dryRun ? r.expiredCount : `${r.deletedCount} de ${r.expiredCount}`}</Item>
            <Item label="worker">{r.workerId ?? '—'}</Item>
          </tbody>
        </table>
      </div>

      {r.error && <div className="mb-5"><Alert tone="danger"><b>Erro:</b> <span className="[overflow-wrap:anywhere]">{r.error}</span></Alert></div>}
      {r.status === 'queued' && <Empty title="Aguardando um worker">A execução começa assim que um worker livre pegar da fila.</Empty>}
      {workerSilent(r) && <div className="mb-5"><Alert>O worker não está respondendo.</Alert></div>}
      {r.status === 'running' && <Empty title="Executando…">O resultado aparece aqui quando terminar, sem precisar recarregar.</Empty>}
      {r.result && <Result r={r} />}
    </PullToRefresh>
  )
}

const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <tr>
    <th scope="row" className="w-48 !font-normal">{label}</th>
    <td className="[overflow-wrap:anywhere]">{children}</td>
  </tr>
)

function Result({ r }: { r: RunDetail }) {
  const res = r.result!
  const [q, setQ] = useState('')
  const [health, setHealth] = useState<Health | ''>('')

  const folders = useMemo(
    () => res.folders.map((f) => ({ ...f, health: classify(f) })).sort((a, b) => HEALTH[a.health].order - HEALTH[b.health].order || a.rotableName.localeCompare(b.rotableName)),
    [res.folders],
  )
  const needle = q.trim().toLowerCase()
  const shown = folders.filter((f) => (!health || f.health === health) && (!needle || f.rotableName.toLowerCase().includes(needle)))
  const expiredByFolder = useMemo(() => Map.groupBy(res.expired, (e) => e.folder), [res.expired])

  return (
    <div className="flex flex-col gap-8">
      {res.failures.length > 0 && (
        <Card title={`Falhas (${res.failures.length})`}>
          <ul className="flex flex-col gap-2 text-sm">
            {res.failures.map((f, i) => (
              <li key={i} className="min-w-0">
                <Badge tone="danger">{f.stage}</Badge> <span className="font-medium [overflow-wrap:anywhere]">{f.target}</span>
                <p className="text-xs text-muted [overflow-wrap:anywhere]">{f.message}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={`Pastas (${folders.length})`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <Input type="search" aria-label="Buscar pasta" placeholder="Buscar pasta…" value={q} onChange={(e) => setQ(e.target.value)} className="sm:flex-1" />
          <Select aria-label="Filtrar por saúde" value={health} onChange={(e) => setHealth(e.target.value as Health | '')} className="sm:w-52">
            <option value="">Todas</option>
            {(Object.keys(HEALTH) as Health[]).map((h) => <option key={h} value={h}>{HEALTH[h].label} ({folders.filter((f) => f.health === h).length})</option>)}
          </Select>
        </div>
        {folders.length === 0 ? (
          <Empty title="Nenhuma pasta com arquivos">Pastas vazias não entram no relatório.</Empty>
        ) : shown.length === 0 ? (
          <Empty title="Nada encontrado">Nenhuma pasta combina com o filtro. Limpe a busca ou escolha “Todas”.</Empty>
        ) : (
          <ul className="[&>li:nth-child(even)]:bg-surface-2 [&>li:nth-child(odd)]:bg-surface">
            {shown.map((f) => {
              const files = expiredByFolder.get(f.rotableName) ?? []
              return (
                <li key={f.rotableId} className="px-4 py-3">
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                    <p className="min-w-0 flex-1 text-sm font-bold [overflow-wrap:anywhere]">{f.rotableName}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span title="Arquivos dentro do período / esperado">{f.active}/{f.expectedCount} ativos</span>
                      {f.expired > 0 && <span>· {plural(f.expired, 'vencido', 'vencidos')}</span>}
                      <Badge tone={HEALTH[f.health].tone}>{HEALTH[f.health].label}</Badge>
                    </div>
                  </div>
                  {f.anchoredFileName && <p className="mt-1 text-xs text-danger [overflow-wrap:anywhere]">Preservado (último backup): {f.anchoredFileName}</p>}
                  {files.length > 0 && (
                    <details className="mt-1.5 text-xs">
                      <summary className="cursor-pointer text-link hover:underline">{plural(files.length, r.dryRun ? 'arquivo seria apagado' : 'arquivo apagado', r.dryRun ? 'arquivos seriam apagados' : 'arquivos apagados')}</summary>
                      <ul className="mt-1.5 flex flex-col gap-1 pl-3">
                        {files.map((e) => (
                          <li key={e.fileId} className="flex flex-wrap justify-between gap-x-3 [overflow-wrap:anywhere]">
                            <span className="font-mono">{e.fileName}</span>
                            <span className="text-muted">{formatDateTime(e.createdTime)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
