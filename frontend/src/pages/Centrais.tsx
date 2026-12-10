import { useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../auth'
import { can } from '../permissions'
import { api, ApiError, errorText, type CentralAlerts, type ServiceAccount } from '../api'
import { formatDateTime, formatRelative } from '../format'
import { conventionRootPath } from '../rootPath'
import { hasSecret, NO_SECRET_MESSAGE } from '../secrets'
import { useResource } from '../useResource'
import { IconPlus } from '../ui/icons'
import { Badge, Button, ConfirmDialog, Dialog, Empty, ErrorState, Field, Input, PageHeader, PullToRefresh, RefreshButton, RowMenu, Skeleton, useToast, SearchInput, Clip, cx, Select, Tip, SortTh, usePaged, Status } from '../ui/ui'
import { nextSort, sortRows, type Sort } from '../sorting'
// "último backup" crescente: quem nunca enviou e quem está há mais tempo sem enviar vêm primeiro
const at = (v: string | null) => (v ? Date.parse(v) : null)

type Issued = { account: ServiceAccount; token: string }
type Confirm = { kind: 'token' | 'revoke' | 'delete'; account: ServiceAccount }

/** Como a central aparece para gente: o nome de exibição, se houver. */
const labelOf = (a: ServiceAccount) => a.displayName || a.name

const CONFIRM = {
  token: { title: 'Gerar token novo?', label: 'Gerar', text: 'O token atual para de valer na hora, e a central para de mandar backup até receber o novo.' },
  revoke: { title: 'Desativar esta central?', label: 'Desativar', text: 'A central para de mandar backup até você reativar; o token continua o mesmo.' },
  delete: { title: 'Apagar esta conta?', label: 'Apagar', text: 'A conta some de vez e o token dela para de funcionar.' },
}

export function CentraisPage() {
  const list = useResource<{ data: ServiceAccount[] }>('/v1/service-accounts')
  const canOperate = can(useAuth().user, 'panel.operate')
  const toast = useToast()
  const [editing, setEditing] = useState<ServiceAccount | 'new' | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [pending, setPending] = useState(false)

  async function act(c: Confirm) {
    setPending(true)
    try {
      const base = `/v1/service-accounts/${c.account.id}`
      if (c.kind === 'token') setIssued(await api<Issued>(`${base}/token`, { method: 'POST' }))
      else if (c.kind === 'revoke') { await api(`${base}/revoke`, { method: 'POST' }); toast(`${labelOf(c.account)} desativada.`) }
      else { await api(base, { method: 'DELETE' }); toast(`${labelOf(c.account)} apagada.`) }
      setConfirm(null)
      void list.reload({ silent: true })
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setPending(false)
    }
  }

  async function restore(a: ServiceAccount) {
    try {
      await api(`/v1/service-accounts/${a.id}/restore`, { method: 'POST' })
      toast(`${labelOf(a)} reativada.`)
      void list.reload({ silent: true })
    } catch (err) {
      toast(errorText(err), 'danger')
    }
  }

  const [q, setQ] = useState('')
  const [onlyAlerts, setOnlyAlerts] = useState(false)
  const alerts = useResource<CentralAlerts>('/v1/alerts')
  const staleNames = useMemo(() => new Set((alerts.data?.stale ?? []).map((s) => s.name)), [alerts.data])
  const ipsOf = useMemo(() => new Map((alerts.data?.multiIp ?? []).map((m) => [m.name, m.ips])), [alerts.data])
  const all = useMemo(() => list.data?.data ?? [], [list.data])
  const needle = q.trim().toLowerCase()
  type Col = 'name' | 'status' | 'path' | 'used'
  const INITIAL: Sort<Col> = { key: 'name', dir: 'asc' }
  const [sort, setSort] = useState(INITIAL)
  const by: Record<Col, (a: ServiceAccount) => string | number | null> = { name: (a) => labelOf(a), status: (a) => (a.revokedAt ? 1 : 0), path: (a) => a.root_path, used: (a) => at(a.lastUsedAt) }
  const onSort = (k: Col) => setSort((s) => nextSort(s, k, k === 'status' ? 'desc' : 'asc', INITIAL))
  const rows = sortRows(all
    .filter((a) => !onlyAlerts || staleNames.has(a.name) || ipsOf.has(a.name))
    .filter((a) => !needle || [a.name, a.displayName ?? '', a.root_path, a.description ?? ''].some((v) => v.toLowerCase().includes(needle))),
    by[sort.key], sort.dir, (a) => a.name)
  const paged = usePaged(rows, JSON.stringify([needle, onlyAlerts, sort]), 'centrais')
  return (
    <PullToRefresh onRefresh={() => list.reload()}>
      <PageHeader
        title="centrais"
        description="contas de serviço, com permissão apenas de mandar backups para a própria pasta."
        actions={<>
          <RefreshButton onClick={() => void list.reload()} pending={list.loading} />
          {canOperate && <Button variant="primary" onClick={() => setEditing('new')}><IconPlus /> Nova central</Button>}
        </>}
        below={all.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchInput aria-label="Buscar central" placeholder="Buscar por nome, pasta ou descrição…" value={q} onValue={setQ} className="sm:max-w-sm" />
            <Select aria-label="Filtrar por alerta" value={onlyAlerts ? 'alerta' : ''} onChange={(e) => setOnlyAlerts(e.target.value === 'alerta')} className="sm:max-w-56">
              <option value="">Todas as centrais</option>
              <option value="alerta">Só com alerta ({staleNames.size + [...ipsOf.keys()].filter((n) => !staleNames.has(n)).length})</option>
            </Select>
          </div>
        )}
      />

      {list.loading ? <Skeleton rows={4} /> : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.reload()} />
      ) : rows.length === 0 && (needle || onlyAlerts) ? (
        <Empty title={onlyAlerts && !needle ? 'Nenhuma central com alerta' : 'Nenhuma central com esse filtro'} action={<Button onClick={() => { setQ(''); setOnlyAlerts(false) }}>Limpar filtros</Button>} />
      ) : rows.length === 0 ? (
        <Empty title="Nenhuma central ainda" action={canOperate && <Button onClick={() => setEditing('new')}>criar a primeira</Button>}>
          As centrais configuradas antes disso continuam usando contas de usuário e seguem funcionando normalmente.
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          {paged.pager}
          {/* larguras fixas: trocar de página não mexe nas colunas (o nome fica com a sobra); no celular rola de lado */}
          <table className="zebra min-w-[56rem] table-fixed">
            <thead><tr><SortTh k="name" label="nome" sort={sort} onSort={onSort} /><SortTh k="path" label="pasta" sort={sort} onSort={onSort} className="w-56" /><th className="w-48">token</th><SortTh k="used" label="último backup" sort={sort} onSort={onSort} className="w-36" /><SortTh k="status" label="status" sort={sort} onSort={onSort} className="w-40" /><th className="w-16"><span className="sr-only">ações</span></th></tr></thead>
            <tbody>
              {paged.rows.map((a) => (
                <tr key={a.id} className={cx(a.revokedAt && '[&>td:not(:last-child)]:opacity-60')}>
                  {/* textos longos cortam com "…" e abrem num balão: a tabela não estica para os lados */}
                  <td>
                    {/* desativada: nome e token riscados (o token não vale enquanto ela estiver inativa) */}
                    <Clip text={labelOf(a)} className={cx('font-bold', a.revokedAt && 'line-through')} />
                    {a.displayName && <Clip copy text={a.name} className="font-mono text-xs text-muted" />}
                    {a.description && <Clip text={a.description} className="text-xs text-muted" />}
                  </td>
                  <td className="font-mono text-muted"><Clip copy text={a.root_path} /></td>
                  <td className={cx('font-mono whitespace-nowrap text-muted', a.revokedAt && 'line-through')}>uoe_svc_{a.tokenPrefix}…</td>
                  {/* sem backup há mais que o limite dos alertas: vermelho */}
                  <td className={cx('whitespace-nowrap', staleNames.has(a.name) && 'font-bold text-danger')} title={a.lastUsedAt ? formatDateTime(a.lastUsedAt) : undefined}>
                    {a.lastUsedAt ? formatRelative(a.lastUsedAt) : <span className={staleNames.has(a.name) ? undefined : 'text-muted'}>nunca</span>}
                  </td>
                  <td className="whitespace-nowrap">
                    {/* status primeiro: os colchetes ficam em coluna; o alerta de IPs vem depois */}
                    <span className="inline-flex items-center gap-2">
                      <Status active={!a.revokedAt} name={labelOf(a)} onToggle={canOperate ? () => (a.revokedAt ? void restore(a) : setConfirm({ kind: 'revoke', account: a })) : undefined} />
                      {ipsOf.get(a.name) && <Tip text={`Enviou de ${ipsOf.get(a.name)!.length} IPs nos últimos ${alerts.data?.ipWindowDays} dias: ${ipsOf.get(a.name)!.join(', ')}. Pode ser o mesmo token em duas centrais.`} label="Mais de um IP"><Badge tone="warning">{ipsOf.get(a.name)!.length} IPs</Badge></Tip>}
                    </span>
                  </td>
                  <td className="text-right">
                    {canOperate && <RowMenu
                      label={`Ações de ${labelOf(a)}`}
                      actions={[
                        { label: 'Editar', onSelect: () => setEditing(a) },
                        { label: 'Gerar token novo', onSelect: () => setConfirm({ kind: 'token', account: a }) },
                        a.revokedAt
                          ? { label: 'Reativar', onSelect: () => void restore(a) }
                          : { label: 'Desativar', onSelect: () => setConfirm({ kind: 'revoke', account: a }), danger: true },
                        { label: 'Apagar', onSelect: () => setConfirm({ kind: 'delete', account: a }), danger: true },
                      ]}
                    />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <AccountForm
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(res) => {
            setEditing(null)
            if ('token' in res) setIssued(res)
            else toast(`${labelOf(res)} salva.`)
            void list.reload({ silent: true })
          }}
        />
      )}

      {confirm && (
        <ConfirmDialog open title={CONFIRM[confirm.kind].title} confirmLabel={CONFIRM[confirm.kind].label} pending={pending} onCancel={() => setConfirm(null)} onConfirm={() => void act(confirm)}>
          <b>{labelOf(confirm.account)}</b>: {CONFIRM[confirm.kind].text}
        </ConfirmDialog>
      )}

      {issued && <TokenDialog issued={issued} onClose={() => setIssued(null)} />}
    </PullToRefresh>
  )
}

export function TokenDialog({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const toast = useToast()
  // navigator.clipboard só existe em HTTPS/localhost; em HTTP vira o aviso de copiar na mão
  const copy = () =>
    Promise.resolve().then(() => navigator.clipboard.writeText(issued.token)).then(
      () => toast('Token copiado.'),
      () => toast('Não deu para copiar; selecione o token e copie na mão.', 'danger'),
    )
  return (
    <Dialog open sticky onClose={onClose} title={`token de ${issued.account.name}`} footer={<Button variant="primary" onClick={onClose}>já copiei</Button>}>
      <div className="flex flex-col gap-3 text-sm">
        <p>Este token não aparece de novo. Na central, rode o <code>pvx autobackup setup</code> e cole o token quando ele pedir.</p>
        <div className="flex items-center gap-2 bg-surface px-3 py-2">
          <code className="min-w-0 flex-1 font-mono break-all select-all">{issued.token}</code>
          <Button onClick={() => void copy()}>copiar</Button>
        </div>
      </div>
    </Dialog>
  )
}

function AccountForm({ account, onClose, onSaved }: { account: ServiceAccount | null; onClose: () => void; onSaved: (r: Issued | ServiceAccount) => void }) {
  const isNew = !account
  const [name, setName] = useState(account?.name ?? '')
  const [rootPath, setRootPath] = useState(account?.root_path ?? '')
  const [description, setDescription] = useState(account?.description ?? '')
  const [displayName, setDisplayName] = useState(account?.displayName ?? '')
  const [conv, setConv] = useState({ cliente: '', contrato: '', empresa: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  // os três campos do padrão do pvx preenchem nome e pasta juntos
  const setConvField = (k: keyof typeof conv, v: string) => {
    const next = { ...conv, [k]: v }
    setConv(next)
    const path = conventionRootPath(next.cliente, next.contrato, next.empresa)
    if (path) {
      setRootPath(path)
      if (isNew) setName(path.slice('clientes/'.length))
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const leaked = Object.fromEntries((['description', 'displayName'] as const).filter((k) => hasSecret(k === 'description' ? description : displayName)).map((k) => [k, NO_SECRET_MESSAGE]))
    if (Object.keys(leaked).length) { setErrors(leaked); return }
    setPending(true)
    setErrors({})
    setFormError(null)
    try {
      const body = { root_path: rootPath.trim(), description: description.trim() || null, displayName: displayName.trim() || null }
      const res = isNew
        ? await api<Issued>('/v1/service-accounts', { method: 'POST', json: { name: name.trim(), ...body } })
        : await api<ServiceAccount>(`/v1/service-accounts/${account.id}`, { method: 'PATCH', json: body })
      onSaved(res)
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields)
      setFormError(errorText(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={isNew ? 'nova central' : `editar ${labelOf(account)}`}
      footer={<><Button onClick={onClose}>cancelar</Button><Button variant="primary" type="submit" form="svc-form" pending={pending}>{isNew ? 'criar e ver o token' : 'salvar'}</Button></>}
    >
      <form id="svc-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {isNew && (
          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="mb-1 text-sm text-muted">No padrão do pvx (opcional): preenche o nome e a pasta</legend>
            {/* com "ex.:" no placeholder, o rótulo visível é o que diz o que é cada campo */}
            <Field label="Cliente">{(f) => <Input id={f.id} placeholder="ex.: acme" value={conv.cliente} onChange={(e) => setConvField('cliente', e.target.value)} />}</Field>
            <Field label="Contrato">{(f) => <Input id={f.id} placeholder="ex.: 001" value={conv.contrato} onChange={(e) => setConvField('contrato', e.target.value)} />}</Field>
            <Field label="Empresa">{(f) => <Input id={f.id} placeholder="ex.: 002" value={conv.empresa} onChange={(e) => setConvField('empresa', e.target.value)} />}</Field>
          </fieldset>
        )}
        <div className={isNew ? 'grid gap-4 sm:grid-cols-2' : 'contents'}>
        {isNew && (
          <Field label="Nome" error={errors.name} help="Letras minúsculas, números e -. É o que identifica a central na pasta e na auditoria, e não dá para mudar depois.">
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: acme-telecom" className="font-mono" spellCheck={false} autoComplete="off" />}
          </Field>
        )}
        <Field label="Nome de exibição (opcional)" error={errors.displayName}>
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} placeholder="ex.: ACME Telecom" />}
        </Field>
        </div>
        <Field label="Pasta no Drive" error={errors.root_path} help="Os backups da central caem dentro dela.">
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={rootPath} onChange={(e) => setRootPath(e.target.value)} placeholder="ex.: clientes/acmetelecom" className="font-mono" spellCheck={false} autoComplete="off" />}
        </Field>
        <Field label="Descrição (opcional)" error={errors.description}>
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ex.: central da matriz, Issabel" />}
        </Field>
        {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
      </form>
    </Dialog>
  )
}
