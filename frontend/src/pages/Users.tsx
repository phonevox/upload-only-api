import { useState, type FormEvent } from 'react'
import { api, ApiError, errorText, type Role, type User } from '../api'
import { useAuth } from '../auth'
import { useResource } from '../useResource'
import { Badge, Button, ConfirmDialog, Dialog, Empty, ErrorState, Field, Input, PageHeader, PullToRefresh, RefreshButton, RowMenu, Select, Skeleton, useToast, type RowAction } from '../ui/ui'
import { IconFolder, IconMail, IconPlus, IconShield } from '../ui/icons'

const ROLE_LABEL: Record<Role, string> = { user: 'Usuário', admin: 'Admin', superadmin: 'Superadmin' }
const ROLE_TONE = { user: 'neutral', admin: 'accent', superadmin: 'warning' } as const

export function UsersPage() {
  const { user: me } = useAuth()
  const users = useResource<{ data: User[] }>('/v1/users')
  const toast = useToast()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [removing, setRemoving] = useState<User | null>(null)
  const [removePending, setRemovePending] = useState(false)

  const isSuper = me?.role === 'superadmin'
  // só superadmin mexe em superadmin (o backend também barra)
  // root (do seed) é protegido: só ele se edita, ninguém apaga; ninguém apaga a si mesmo
  const isRoot = (u: User) => u.username === ROOT
  const canManage = (u: User) => (isRoot(u) ? me?.username === ROOT : isSuper || u.role !== 'superadmin')

  const needle = q.trim().toLowerCase()
  const list = (users.data?.data ?? [])
    .filter((u) => !needle || u.username.toLowerCase().includes(needle) || u.email?.toLowerCase().includes(needle))
    .sort((a, b) => a.username.localeCompare(b.username))

  const actionsFor = (u: User): RowAction[] => [
    { label: 'Editar', onSelect: () => setEditing(u), disabled: !canManage(u) },
    { label: 'Apagar', danger: true, onSelect: () => setRemoving(u), disabled: !canManage(u) || isRoot(u) || u.username === me?.username },
  ]

  async function remove() {
    if (!removing) return
    setRemovePending(true)
    try {
      await api(`/v1/users/${encodeURIComponent(removing.username)}`, { method: 'DELETE' })
      users.setData((d) => d && { data: d.data.filter((x) => x.username !== removing.username) })
      toast(`Usuário ${removing.username} apagado.`)
      setRemoving(null)
      document.querySelector<HTMLElement>('h1')?.focus()
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setRemovePending(false)
    }
  }

  return (
    <PullToRefresh onRefresh={() => users.reload()}>
      <PageHeader
        title="Usuários"
        description="Contas da API de upload e do painel."
        actions={
          <>
            <RefreshButton onClick={() => void users.reload()} pending={users.loading} />
            <Button variant="primary" onClick={() => setEditing('new')}><IconPlus /> Novo usuário</Button>
          </>
        }
        below={users.data && users.data.data.length > 0 && <Input type="search" aria-label="Buscar usuário" placeholder="Buscar por nome ou email…" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-sm" />}
      />

      {users.loading ? <Skeleton rows={4} /> : users.error ? <ErrorState error={users.error} onRetry={() => void users.reload()} /> : list.length === 0 ? (
        needle ? (
          <Empty title={`Nenhum usuário com “${q.trim()}”`} action={<Button onClick={() => setQ('')}>Limpar busca</Button>} />
        ) : (
          <Empty title="Nenhum usuário" action={<Button variant="primary" onClick={() => setEditing('new')}>Criar usuário</Button>} />
        )
      ) : (
        <ul className="[&>li:nth-child(even)]:bg-surface-2 [&>li:nth-child(odd)]:bg-surface">
          {list.map((u) => (
            <UserRow key={u.id} user={u} isMe={u.username === me?.username} locked={!canManage(u)} actions={actionsFor(u)} />
          ))}
        </ul>
      )}

      <UserDialog
        target={editing}
        isSuper={isSuper}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          setEditing(null)
          toast(msg)
          void users.reload({ silent: true })
        }}
      />
      <ConfirmDialog open={!!removing} title="Apagar usuário" confirmLabel="Apagar" pending={removePending} onCancel={() => setRemoving(null)} onConfirm={() => void remove()}>
        Apagar <b className="[overflow-wrap:anywhere]">{removing?.username}</b>? O token dele para de funcionar na hora. Não dá para desfazer.
      </ConfirmDialog>
    </PullToRefresh>
  )
}

// A linha não é clicável: as ações ficam só nos três pontinhos.
function UserRow({ user: u, isMe, locked, actions }: { user: User; isMe: boolean; locked: boolean; actions: RowAction[] }) {
  return (
    <li className="flex items-center gap-2 pr-2">
      <div
        aria-description={locked ? 'Só um superadmin pode alterar esta conta.' : undefined}
        className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
      >
        <span className="flex min-w-0 items-center gap-2 sm:w-56 sm:flex-none">
          {/* ">" marca a sua conta; a coluna existe em todas as linhas para os nomes ficarem alinhados */}
          <span aria-hidden="true" className="w-2 shrink-0 font-bold text-link">{isMe ? '>' : ''}</span>
          <span className="truncate font-bold" title={u.username}>{u.username}</span>
          {isMe && <span className="sr-only">(você)</span>}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-1.5"><IconShield className="size-3.5" aria-label="Papel" /><Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge></span>
          {u.email && <span className="flex min-w-0 items-center gap-1.5"><IconMail className="size-3.5 shrink-0" aria-label="Email" /><span className="truncate">{u.email}</span></span>}
          {u.root_path && <span className="flex min-w-0 items-center gap-1.5"><IconFolder className="size-3.5 shrink-0" aria-label="Pasta raiz" /><span className="truncate font-mono text-xs">{u.root_path}</span></span>}
        </span>
      </div>
      <RowMenu label={`Opções de ${u.username}`} actions={actions} />
    </li>
  )
}

const ROOT = 'root'

function UserDialog({ target, isSuper, onClose, onSaved }: { target: User | 'new' | null; isSuper: boolean; onClose: () => void; onSaved: (msg: string) => void }) {
  const isNew = target === 'new'
  const u = isNew ? null : target
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const close = () => { setErrors({}); setFormError(null); onClose() }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const val = (k: string) => String(f.get(k) ?? '').trim()
    const body: Record<string, string> = {}
    if (isNew) body.username = val('username')
    if (val('password')) body.password = String(f.get('password'))
    if (f.has('role')) body.role = val('role') // root: papel travado (select desabilitado não vai no form)
    if (val('email') || !isNew) body.email = val('email')
    if (val('root_path') || !isNew) body.root_path = val('root_path')
    // edição: campos vazios que já estavam vazios não vão; a API não aceita string vazia
    for (const k of ['email', 'root_path']) if (!body[k]) delete body[k]

    setPending(true)
    setErrors({})
    setFormError(null)
    try {
      if (isNew) await api('/v1/users/register', { method: 'POST', json: body })
      else await api(`/v1/users/${encodeURIComponent(u!.username)}`, { method: 'PATCH', json: body })
      setErrors({})
      onSaved(isNew ? `Usuário ${body.username} criado.` : `Usuário ${u!.username} atualizado.`)
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields)
      setFormError(err instanceof ApiError && err.status === 409 ? err.message.replace('User already exists', 'Já existe um usuário com esse nome ou email.').replace('Email already in use', 'Esse email já é de outro usuário.') : errorText(err))
    } finally {
      setPending(false)
    }
  }

  const formId = 'user-form'
  return (
    <Dialog
      open={target !== null}
      onClose={close}
      title={isNew ? 'Novo usuário' : `Editar ${u?.username ?? ''}`}
      footer={<><Button onClick={close}>Cancelar</Button><Button type="submit" form={formId} variant="primary" pending={pending}>{isNew ? 'Criar' : 'Salvar'}</Button></>}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" key={isNew ? 'new' : u?.username}>
        {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
        {isNew && (
          <Field label="Usuário" error={errors.username} hint="Letras, números, _ e -.">
            {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="username" required pattern="[a-zA-Z0-9_\-]+" autoCapitalize="none" spellCheck={false} autoComplete="off" />}
          </Field>
        )}
        <Field label={isNew ? 'Senha' : 'Nova senha'} error={errors.password} hint={isNew ? 'Pelo menos 6 caracteres.' : 'Deixe vazio para manter a atual.'}>
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="password" type="password" minLength={6} required={isNew} autoComplete="new-password" />}
        </Field>
        <Field label="Papel" error={errors.role} hint={u?.username === ROOT ? 'A conta root é sempre superadmin.' : isSuper ? undefined : 'Só um superadmin cria outro superadmin.'}>
          {(x) => (
            <Select id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="role" defaultValue={u?.role ?? 'user'} disabled={u?.username === ROOT}>
              <option value="user">Usuário: só faz upload</option>
              <option value="admin">Admin: upload e painel</option>
              {isSuper && <option value="superadmin">Superadmin: tudo</option>}
            </Select>
          )}
        </Field>
        <Field label="Email (opcional)" error={errors.email}>
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="email" type="email" defaultValue={u?.email ?? ''} autoComplete="off" />}
        </Field>
        <Field label="Pasta raiz no Drive (opcional)" error={errors.root_path} hint="Os uploads dessa conta ficam dentro dessa pasta, por exemplo /clientes/acme.">
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="root_path" defaultValue={u?.root_path ?? ''} className="font-mono" spellCheck={false} autoComplete="off" />}
        </Field>
      </form>
    </Dialog>
  )
}
