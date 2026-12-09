import { Fragment, useEffect, useRef, useState } from 'react'
import { api, errorText, type AuditEvent } from '../api'
import { actionLabel, AUDIT_CATEGORIES, formatValue, splitDetails } from '../audit'
import { formatDateTime, formatRelative } from '../format'
import { useResource } from '../useResource'
import { Button, Checkbox, cx, Empty, ErrorState, Input, PageHeader, PullToRefresh, RefreshButton, Skeleton, useToast } from '../ui/ui'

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

const who = (e: AuditEvent) => (e.actor ?? (e.actorType === 'service' ? 'token desconhecido' : '—'))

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

  const rows = [...(first.data?.data ?? []), ...more.flatMap((p) => p.data)]
  const next = more.length ? more[more.length - 1].nextCursor : first.data?.nextCursor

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
            <div role="radiogroup" aria-label="Categoria" className="flex flex-wrap gap-1 bg-nav p-1">
              {AUDIT_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={f.category === c.id}
                  onClick={() => setF((x) => ({ ...x, category: c.id }))}
                  className={cx('px-3 py-1.5 hover:underline', f.category === c.id ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-hover hover:text-hover-ink')}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Checkbox checked={f.failures} onChange={(e) => setF((x) => ({ ...x, failures: e.target.checked }))} label="Só falhas" />
              <Input type="search" aria-label="Buscar por quem" placeholder="quem (pessoa ou svc:central)…" value={actorInput} onChange={(e) => setActorInput(e.target.value)} className="sm:max-w-56" />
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
              <thead><tr><th>quando</th><th>quem</th><th>o que</th><th>alvo</th><th>resultado</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <Fragment key={e.id}>
                    <tr className="cursor-pointer" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                      <td className="whitespace-nowrap" title={formatDateTime(e.at)}>{formatRelative(e.at)}</td>
                      <td className="whitespace-nowrap">{who(e)}</td>
                      <td className="whitespace-nowrap">{actionLabel(e.action)}</td>
                      <td className="max-w-72 truncate font-mono text-muted" title={e.target ?? undefined}>{e.target ?? '—'}</td>
                      <td className="whitespace-nowrap">
                        {e.ok ? <span className="text-success">ok</span> : <b className="text-danger">falhou</b>}
                        {!e.ok && typeof e.details?.reason === 'string' && <span className="ml-2 text-muted">{e.details.reason}</span>}
                      </td>
                    </tr>
                    {open === e.id && (
                      <tr>
                        <td colSpan={5}>
                          <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[8rem_1fr]">
                            <dt className="text-muted">data</dt><dd>{formatDateTime(e.at)}</dd>
                            <dt className="text-muted">ação</dt><dd className="font-mono">{e.action}</dd>
                            {e.ip && <><dt className="text-muted">ip</dt><dd className="font-mono">{e.ip}</dd></>}
                            <Details details={e.details} />
                          </dl>
                        </td>
                      </tr>
                    )}
                  </Fragment>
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
    </PullToRefresh>
  )
}

/** Mudanças como diff (− antes, + depois) e o resto como chave e valor. Fica dentro do <dl> da linha aberta. */
function Details({ details }: { details: AuditEvent['details'] }) {
  const { changes, rest } = splitDetails(details)
  return (
    <>
      {changes.length > 0 && (
        <>
          <dt className="text-muted">mudou</dt>
          <dd className="flex flex-col gap-2">
            {changes.map((c) => (
              <div key={c.field} className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 font-mono">
                <span className="font-bold">{c.field}</span>
                {c.note !== undefined ? (
                  <span className="text-muted">{c.note}</span>
                ) : (
                  <span className="flex min-w-0 flex-col">
                    <span className="break-all text-danger">− {formatValue(c.from)}</span>
                    <span className="break-all text-success">+ {formatValue(c.to)}</span>
                  </span>
                )}
              </div>
            ))}
          </dd>
        </>
      )}
      {rest.map((d) => (
        <Fragment key={d.key}>
          <dt className="text-muted">{d.key}</dt>
          <dd className="font-mono break-all">{formatValue(d.value)}</dd>
        </Fragment>
      ))}
    </>
  )
}
