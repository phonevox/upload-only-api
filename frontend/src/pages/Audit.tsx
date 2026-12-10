import { useEffect, useRef, useState } from 'react'
import { api, errorText, type AuditEvent } from '../api'
import { actionLabel, actionTone, AUDIT_CATEGORIES, formatValue, splitDetails } from '../audit'
import { formatDateTime, formatRelative } from '../format'
import { useResource } from '../useResource'
import { nextSort, sortRows, type Sort } from '../sorting'
import { Button, Checkbox, Dialog, SortTh, Empty, ErrorState, Input, PageHeader, PullToRefresh, RefreshButton, Segmented, Skeleton, useToast, SearchInput, Clip } from '../ui/ui'

type Page = { data: AuditEvent[]; nextCursor: number | null }

/** "2026-12-09" (input date) → ISO do começo ou do fim do dia, no fuso do navegador. */
const dayIso = (d: string, end = false) => (d ? new Date(`${d}T${end ? '23:59:59.999' : '00:00:00'}`).toISOString() : '')

function query(f: { category: string; failures: boolean; actor: string; from: string; to: string }, cursor?: number) {
  const p = new URLSearchParams()
  if (f.category) p.set('category', f.category)
  if (f.failures) p.set('ok', 'false')
  if (f.actor.trim()) p.set('actor', f.actor.trim())
  if (f.from) p.set('from', dayIso(f.from))
  if (f.to) p.set('to', dayIso(f.to, true))
  if (cursor) p.set('cursor', String(cursor))
  return `/v1/audit?${p}`
}

export const who = (e: AuditEvent) => (e.actor ?? (e.actorType === 'service' ? 'token desconhecido' : '—'))

export function AuditPage() {
  const toast = useToast()
  const [f, setF] = useState({ category: '', failures: false, actor: '', from: '', to: '' })
  const [actorInput, setActorInput] = useState('')
  const first = useResource<Page>(query(f))
  const [more, setMore] = useState<Page[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [open, setOpen] = useState<number | null>(null)

  // busca por quem: espera parar de digitar
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.actor === actorInput ? x : { ...x, actor: actorInput })), 350)
    return () => clearTimeout(t)
  }, [actorInput])
  // filtro novo ou recarga: recomeça da primeira página e descarta "carregar mais" que ainda esteja a caminho
  const generation = useRef(0)
  useEffect(() => { generation.current++; setMore([]) }, [f])

  type Col = 'at' | 'who' | 'what' | 'target' | 'ok'
  const INITIAL: Sort<Col> = { key: 'at', dir: 'desc' }
  const [sort, setSort] = useState(INITIAL)
  const by: Record<Col, (e: AuditEvent) => string | number | null> = {
    at: (e) => Date.parse(e.at), who: (e) => who(e), what: (e) => actionLabel(e.action), target: (e) => e.target, ok: (e) => (e.ok ? 1 : 0),
  }
  // ordena o que já foi carregado (a API entrega do mais novo ao mais antigo, em páginas)
  const onSort = (k: Col) => setSort((s) => nextSort(s, k, k === 'at' ? 'desc' : 'asc', INITIAL))
  const rows = sortRows([...(first.data?.data ?? []), ...more.flatMap((p) => p.data)], by[sort.key], sort.dir, (e) => -Date.parse(e.at))
  const next = more.length ? more[more.length - 1].nextCursor : first.data?.nextCursor
  const opened = open === null ? null : rows.find((r) => r.id === open) ?? null

  async function loadMore() {
    if (!next) return
    const gen = generation.current
    setLoadingMore(true)
    try {
      const page = await api<Page>(query(f, next))
      if (gen === generation.current) setMore((m) => [...m, page])
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setLoadingMore(false)
    }
  }

  const reload = () => { generation.current++; setMore([]); return first.reload() }

  return (
    <PullToRefresh onRefresh={reload}>
      <PageHeader
        title="auditoria"
        actions={<RefreshButton onClick={() => void reload()} pending={first.loading} />}
        below={
          <div className="flex flex-col gap-3">
            <Segmented label="Categoria" options={AUDIT_CATEGORIES} value={f.category} onChange={(category) => setF((x) => ({ ...x, category }))} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Checkbox checked={f.failures} onChange={(e) => setF((x) => ({ ...x, failures: e.target.checked }))} label="Só falhas" />
              <SearchInput aria-label="Buscar por quem" placeholder="quem (pessoa ou svc:central)…" value={actorInput} onValue={setActorInput} className="sm:max-w-56" />
              <label className="flex items-center gap-2 text-sm text-muted">
                de <Input type="date" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} className="!w-auto" />
              </label>
              <label className="flex items-center gap-2 text-sm text-muted">
                até <Input type="date" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} className="!w-auto" />
              </label>
            </div>
          </div>
        }
      />

      {first.loading ? <Skeleton rows={6} /> : first.error ? (
        <ErrorState error={first.error} onRetry={() => void reload()} />
      ) : rows.length === 0 ? (
        <Empty title={f.failures ? 'Nenhuma falha nesse filtro' : 'Nada registrado nesse filtro'}>
          {f.failures ? 'Se o período estiver certo, está tudo fluindo.' : 'Mude a categoria ou o período para ver mais.'}
        </Empty>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="zebra">
              <thead><tr><SortTh k="at" label="quando" sort={sort} onSort={onSort} /><SortTh k="who" label="quem" sort={sort} onSort={onSort} /><SortTh k="what" label="o que" sort={sort} onSort={onSort} /><SortTh k="target" label="alvo" sort={sort} onSort={onSort} /><SortTh k="ok" label="resultado" sort={sort} onSort={onSort} /><th><span className="sr-only">detalhes</span></th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap" title={formatDateTime(e.at)}>{formatRelative(e.at)}</td>
                    <td className="whitespace-nowrap">{who(e)}</td>
                    <td className="whitespace-nowrap"><ActionChip action={e.action} /></td>
                    <td className="max-w-64 font-mono text-muted">{e.target ? <Clip text={e.target} /> : '—'}</td>
                    {/* motivo da falha corta com "…" e abre num balão: a coluna não empurra a tabela */}
                    <td className="max-w-56">
                      {e.ok ? <span className="text-success">ok</span> : (
                        <span className="flex min-w-0 items-baseline gap-2">
                          <b className="shrink-0 text-danger">falhou</b>
                          {typeof e.details?.reason === 'string' && <Clip text={e.details.reason} className="text-muted" />}
                        </span>
                      )}
                    </td>
                    <td className="w-px text-right"><button type="button" className="link" onClick={() => setOpen(e.id)}>ver</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {next && (
            <div className="mt-4">
              <Button onClick={() => void loadMore()} pending={loadingMore}>carregar mais</Button>
            </div>
          )}
        </>
      )}
      {opened && <EventDialog e={opened} onClose={() => setOpen(null)} />}
    </PullToRefresh>
  )
}

/** Ação: texto simples; só o que apaga ou tira acesso vira selo vermelho. */
export const ActionChip = ({ action }: { action: string }) =>
  actionTone(action) === 'danger'
    ? <span className="bg-[color-mix(in_oklab,var(--color-danger)_16%,transparent)] px-1.5 py-0.5 text-xs font-bold text-danger">{actionLabel(action)}</span>
    : <span>{actionLabel(action)}</span>

function EventDialog({ e, onClose }: { e: AuditEvent; onClose: () => void }) {
  const { changes, rest } = splitDetails(e.details)
  const meta = [who(e), formatDateTime(e.at), e.ip, e.action].filter(Boolean).join(' · ')
  return (
    <Dialog open wide onClose={onClose} title={`${actionLabel(e.action)}${e.target ? ` · ${e.target}` : ''}`}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-xs text-muted">{meta}{!e.ok && <b className="ml-2 text-danger">falhou</b>}</p>
        {changes.length === 0 && rest.length === 0 ? (
          <p className="text-muted">Sem detalhes.</p>
        ) : (
          <dl className="divide-y divide-line border border-line">
            {changes.map((c) => (
              <div key={c.field} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-3 py-2">
                <dt className="text-muted">{c.field}</dt>
                <dd className="min-w-0 text-right font-mono break-all">
                  {c.note !== undefined ? <span className="text-link">{c.note}</span> : (
                    <><s className="text-danger">{formatValue(c.from)}</s> <span aria-hidden="true" className="text-muted">→</span><span className="sr-only">para</span> <span className="text-success">{formatValue(c.to)}</span></>
                  )}
                </dd>
              </div>
            ))}
            {rest.map((d) => (
              <div key={d.key} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-3 py-2">
                <dt className="text-muted">{d.key}</dt>
                <dd className="min-w-0 text-right font-mono break-all">{formatValue(d.value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Dialog>
  )
}

