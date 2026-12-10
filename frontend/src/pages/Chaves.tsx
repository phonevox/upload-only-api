import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth'
import { can } from '../permissions'
import { api, ApiError, errorText, type ProvisioningKey } from '../api'
import { formatDateTime, formatRelative } from '../format'
import { useResource } from '../useResource'
import { hasSecret, NO_SECRET_MESSAGE } from '../secrets'
import { IconPlus } from '../ui/icons'
import { Button, ConfirmDialog, Dialog, Empty, ErrorState, Field, Input, PageHeader, PullToRefresh, RefreshButton, RowMenu, Skeleton, useToast, Clip, SortTh, usePaged, SearchInput, Status, cx } from '../ui/ui'
import { nextSort, sortRows, type Sort } from '../sorting'
const at = (v: string | null) => (v ? Date.parse(v) : null)

type Issued = { key: ProvisioningKey; token: string }
type Confirm = { kind: 'revoke' | 'delete'; key: ProvisioningKey }

const CONFIRM = {
  revoke: { title: 'Revogar esta chave?', label: 'Revogar', text: 'Ela para de criar centrais na hora. As centrais criadas com ela continuam funcionando.' },
  delete: { title: 'Apagar esta chave?', label: 'Apagar', text: 'A chave some de vez. As centrais criadas com ela continuam funcionando.' },
}

/** Chaves que os técnicos usam na central (pvx autobackup) para criar a conta dela, sem senha nenhuma. */
export function ChavesPage() {
  const list = useResource<{ data: ProvisioningKey[] }>('/v1/provisioning-keys')
  const canOperate = can(useAuth().user, 'panel.operate')
  const toast = useToast()
  const [editing, setEditing] = useState<ProvisioningKey | 'new' | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [pending, setPending] = useState(false)

  async function act(c: Confirm) {
    setPending(true)
    try {
      const base = `/v1/provisioning-keys/${c.key.id}`
      if (c.kind === 'revoke') { await api(`${base}/revoke`, { method: 'POST' }); toast(`${c.key.name} revogada.`) }
      else { await api(base, { method: 'DELETE' }); toast(`${c.key.name} apagada.`) }
      setConfirm(null)
      void list.reload({ silent: true })
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setPending(false)
    }
  }

  type Col = 'name' | 'status' | 'by' | 'used'
  const INITIAL: Sort<Col> = { key: 'name', dir: 'asc' }
  const [sort, setSort] = useState(INITIAL)
  const by: Record<Col, (k: ProvisioningKey) => string | number | null> = { name: (k) => k.name, status: (k) => (k.revokedAt ? 1 : 0), by: (k) => k.createdBy, used: (k) => at(k.lastUsedAt) }
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const all = list.data?.data ?? []
  const rows = sortRows(all.filter((k) => !needle || [k.name, k.description ?? '', k.createdBy].some((v) => v.toLowerCase().includes(needle))), by[sort.key], sort.dir, (k) => k.name)
  const paged = usePaged(rows, JSON.stringify([needle, sort]), 'chaves')
  const onSort = (k: Col) => setSort((s) => nextSort(s, k, k === 'used' || k === 'status' ? 'desc' : 'asc', INITIAL))
  return (
    <PullToRefresh onRefresh={() => list.reload()}>
      <PageHeader
        title="chaves de provisionamento"
        description="chaves do pvx, com permissão apenas de criar centrais, sem usar senha."
        actions={<>
          <RefreshButton onClick={() => void list.reload()} pending={list.loading} />
          {canOperate && <Button variant="primary" onClick={() => setEditing('new')}><IconPlus /> Nova chave</Button>}
        </>}
        below={all.length > 0 && <SearchInput aria-label="Buscar chave" placeholder="Buscar por nome, descrição ou autor…" value={q} onValue={setQ} className="sm:max-w-sm" />}
      />

      {list.loading ? <Skeleton rows={3} /> : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.reload()} />
      ) : rows.length === 0 && needle ? (
        <Empty title="Nenhuma chave com essa busca" action={<Button onClick={() => setQ('')}>Limpar busca</Button>} />
      ) : rows.length === 0 ? (
        <Empty title="Nenhuma chave ainda" action={canOperate && <Button onClick={() => setEditing('new')}>criar a primeira</Button>}>
          Sem chave, crie as centrais aqui no painel.
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          {paged.pager}
          {/* larguras fixas: trocar de página não mexe nas colunas (o nome fica com a sobra); no celular rola de lado */}
          <table className="zebra min-w-[48rem] table-fixed">
            <thead><tr><SortTh k="name" label="nome" sort={sort} onSort={onSort} /><th className="w-48">token</th><SortTh k="by" label="criada por" sort={sort} onSort={onSort} className="w-44" /><SortTh k="used" label="último uso" sort={sort} onSort={onSort} className="w-36" /><SortTh k="status" label="status" sort={sort} onSort={onSort} className="w-32" /><th className="w-16"><span className="sr-only">ações</span></th></tr></thead>
            <tbody>
              {paged.rows.map((k) => (
                <tr key={k.id} className={k.revokedAt ? '[&>td:not(:last-child)]:opacity-60' : undefined}>
                  <td>
                    <Clip text={k.name} className={cx('font-bold', k.revokedAt && 'line-through')} />
                    {k.description && <Clip text={k.description} className="text-xs text-muted" />}
                  </td>
                  <td className={cx('font-mono whitespace-nowrap text-muted', k.revokedAt && 'line-through')}>uoe_prv_{k.tokenPrefix}…</td>
                  <td className="text-muted" title={formatDateTime(k.createdAt)}><Clip text={k.createdBy} /></td>
                  <td className="whitespace-nowrap" title={k.lastUsedAt ? formatDateTime(k.lastUsedAt) : undefined}>
                    {k.lastUsedAt ? formatRelative(k.lastUsedAt) : <span className="text-muted">nunca</span>}
                  </td>
                  <td><Status active={!k.revokedAt} off="revogado" name={k.name} onToggle={canOperate && !k.revokedAt ? () => setConfirm({ kind: 'revoke', key: k }) : undefined} /></td>
                  <td className="text-right">
                    {canOperate && <RowMenu
                      label={`Ações de ${k.name}`}
                      actions={[
                        { label: 'Editar', onSelect: () => setEditing(k) },
                        ...(k.revokedAt ? [] : [{ label: 'Revogar', onSelect: () => setConfirm({ kind: 'revoke', key: k }), danger: true }]),
                        { label: 'Apagar', onSelect: () => setConfirm({ kind: 'delete', key: k }), danger: true },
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
        <KeyForm
          keyToEdit={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(r) => {
            setEditing(null)
            if ('token' in r) setIssued(r)
            else toast(`${r.name} salva.`)
            void list.reload({ silent: true })
          }}
        />
      )}

      {confirm && (
        <ConfirmDialog open title={CONFIRM[confirm.kind].title} confirmLabel={CONFIRM[confirm.kind].label} pending={pending} onCancel={() => setConfirm(null)} onConfirm={() => void act(confirm)}>
          <b>{confirm.key.name}</b>: {CONFIRM[confirm.kind].text}
        </ConfirmDialog>
      )}

      {issued && <KeyTokenDialog issued={issued} onClose={() => setIssued(null)} />}
    </PullToRefresh>
  )
}

function KeyTokenDialog({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const toast = useToast()
  const copy = () =>
    Promise.resolve().then(() => navigator.clipboard.writeText(issued.token)).then(
      () => toast('Chave copiada.'),
      () => toast('Não deu para copiar; selecione a chave e copie na mão.', 'danger'),
    )
  return (
    <Dialog open sticky onClose={onClose} title={`chave ${issued.key.name}`} footer={<Button variant="primary" onClick={onClose}>já copiei</Button>}>
      <div className="flex flex-col gap-3 text-sm">
        <p>Esta chave não aparece de novo. Guarde num lugar seguro: na central, o <code>pvx autobackup setup</code> pede ela para criar a conta.</p>
        <div className="flex items-center gap-2 bg-surface px-3 py-2">
          <code className="min-w-0 flex-1 font-mono break-all select-all">{issued.token}</code>
          <Button onClick={() => void copy()}>copiar</Button>
        </div>
      </div>
    </Dialog>
  )
}

function KeyForm({ keyToEdit, onClose, onSaved }: { keyToEdit: ProvisioningKey | null; onClose: () => void; onSaved: (r: Issued | ProvisioningKey) => void }) {
  const isNew = !keyToEdit
  const [name, setName] = useState(keyToEdit?.name ?? '')
  const [description, setDescription] = useState(keyToEdit?.description ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(name)) errs.name = 'Use letras minúsculas, números e -, com pelo menos 2 caracteres.'
    if (hasSecret(description)) errs.description = NO_SECRET_MESSAGE
    setErrors(errs)
    if (Object.keys(errs).length) return
    setPending(true)
    setFormError(null)
    try {
      const json = { name, description: description.trim() || null }
      onSaved(isNew
        ? await api<Issued>('/v1/provisioning-keys', { method: 'POST', json })
        : await api<ProvisioningKey>(`/v1/provisioning-keys/${keyToEdit.id}`, { method: 'PATCH', json }))
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields)
      setFormError(errorText(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={isNew ? 'nova chave de provisionamento' : `editar ${keyToEdit.name}`}
      footer={<><Button onClick={onClose}>cancelar</Button><Button variant="primary" type="submit" form="key-form" pending={pending}>{isNew ? 'criar e ver a chave' : 'salvar'}</Button></>}
    >
      <form id="key-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Nome" error={errors.name} help="Letras minúsculas, números e -. Aparece na auditoria como quem criou cada central; trocar o nome não muda a chave.">
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: tecnicos" className="font-mono" spellCheck={false} autoComplete="off" />}
        </Field>
        <Field label="Descrição (opcional)" error={errors.description}>
          {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ex.: instalação de centrais pela equipe técnica" />}
        </Field>
        {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
      </form>
    </Dialog>
  )
}
