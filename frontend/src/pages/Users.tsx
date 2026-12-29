import { useMemo, useState, type FormEvent } from 'react'
import { api, ApiError, errorText, type LoginModes, type Role, type ServiceAccount, type User } from '../api'
import { useAuth } from '../auth'
import { useResource } from '../useResource'
import { Button, Checkbox, Clip, cx, Tip, ConfirmDialog, Dialog, Empty, ErrorState, Field, Input, PageHeader, PullToRefresh, RefreshButton, RowMenu, Select, Skeleton, useToast, type RowAction, SearchInput, usePaged, Status } from '../ui/ui'
import { can, choicesFor, defaultPermissions, DEPENDS_ON, PERMISSION_GROUPS, PERMISSIONS, PRESETS, presetOf, withDependencies, type Permission } from '../permissions'
import { Illusionary } from '../ui/Illusionary'
import { IconFolder, IconMail, IconPlus } from '../ui/icons'
import { nextSort, type Sort } from '../sorting'
import { levelOf, sortUsers, type Level, type SortDir, type UserSortKey } from '../userSort'
import { TokenDialog } from './Centrais'
import { hasSecret, NO_SECRET_MESSAGE } from '../secrets'

/** Nome de central a partir do usuário: a central só aceita minúsculas, números e - ("clinica_ad" vira "clinica-ad"). */
const centralName = (username: string) => username.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')

const INITIAL_SORT: Sort<UserSortKey> = { key: 'name', dir: 'asc' }

const ROLE_LABEL: Record<Role, string> = { user: 'Usuário', admin: 'Admin', superadmin: 'Superadmin' }
// usuário comum é o normal: sem fundo. Admin, superadmin e personalizado se destacam.
// nível como [tag], no padrão dos [links] e do [ativo]: só a cor muda. Comum apagado; superadmin destaca.
const tag = "whitespace-nowrap before:content-['['] after:content-[']']"

/** [nível] colorido (cores em index.css). Só Aegis: o nível daqui não vale; mostra de onde a conta é. */
function Tier({ u, only }: { u: User; only: boolean }) {
  if (only) return u.aegis
    ? <span title="Entra pelo Aegis"><Illusionary text="aegis" className={cx(tag, 'tier-aegis')} /></span>
    : <span className={cx(tag, 'text-muted')} title="Conta antiga: só envia backup com o token">antiga</span>
  const level = levelOf(u)
  return <span className={cx(tag, level === 'user' ? 'text-muted' : `tier-${level}`)} title={u.custom ? 'Personalizado' : ROLE_LABEL[u.role]}>{level}</span>
}

export function UsersPage() {
  const { user: me } = useAuth()
  const users = useResource<{ data: User[] }>('/v1/users')
  // só Aegis: contas e permissões se administram lá; aqui não se cria nem se muda acesso
  const only = useResource<LoginModes>('/v1/panel/aegis').data?.only === true
  const toast = useToast()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [removing, setRemoving] = useState<User | null>(null)
  const [removePending, setRemovePending] = useState(false)
  const [sort, setSort] = useState<Sort<UserSortKey>>(INITIAL_SORT)
  const [level, setLevel] = useState<Level | ''>('')
  // provisório: converter conta de usuário (modelo antigo das centrais) em central
  const centrals = useResource<{ data: ServiceAccount[] }>(can(me, 'panel.view') ? '/v1/service-accounts' : null)
  const centralNames = useMemo(() => new Set((centrals.data?.data ?? []).map((c) => c.name)), [centrals.data])
  const [converting, setConverting] = useState<User | null>(null)
  const [disabling, setDisabling] = useState<User | null>(null)
  const [statusPending, setStatusPending] = useState(false)
  const [convertPending, setConvertPending] = useState(false)
  const [issued, setIssued] = useState<{ account: ServiceAccount; token: string } | null>(null)
  const convertible = (u: User) => u.role === 'user' && !u.custom && !!u.root_path && centralName(u.username).length >= 2

  const isSuper = me?.role === 'superadmin'
  // espelho do backend: root só se edita; superadmin só por superadmin; senão o alvo não pode ter nada que você não tem
  const isRoot = (u: User) => u.username === ROOT
  const canManage = (u: User) =>
    isRoot(u) ? me?.username === ROOT
      : only && u.aegis ? u.id === me?.id || isSuper // o papel daqui não vale
      : u.role === 'superadmin' ? isSuper
      : u.permissions.every((p) => me?.permissions.includes(p))

  const needle = q.trim().toLowerCase()
  const list = sortUsers(
    (users.data?.data ?? [])
      .filter((u) => !level || levelOf(u) === level)
      .filter((u) => !needle || [u.username, u.email ?? '', u.root_path ?? ''].some((v) => v.toLowerCase().includes(needle))),
    sort.key, sort.dir,
  )
  const paged = usePaged(list, JSON.stringify([needle, level, sort]), 'usuários')
  // mesma coluna inverte; coluna nova começa no sentido mais útil (nível: maior primeiro)
  const sortBy = (key: UserSortKey) => setSort((s) => nextSort(s, key, key === 'level' || key === 'status' ? 'desc' : 'asc', INITIAL_SORT))

  const actionsFor = (u: User): RowAction[] => [
    { label: 'Editar', onSelect: () => setEditing(u), disabled: !can(me, 'users.edit') || !canManage(u) },
    ...(can(me, 'panel.operate') && convertible(u)
      ? [{ label: centralNames.has(centralName(u.username)) ? 'Já é central' : 'Converter para central', onSelect: () => setConverting(u), disabled: centralNames.has(centralName(u.username)) }]
      : []),
    // desativar: mesmas travas de apagar (root, a própria conta, quem você não gerencia)
    u.disabledAt
      ? { label: 'Reativar', onSelect: () => void setStatus(u, false), disabled: !can(me, 'users.edit') || !canManage(u) }
      : { label: 'Desativar', danger: true, onSelect: () => setDisabling(u), disabled: !can(me, 'users.edit') || !canManage(u) || isRoot(u) || u.username === me?.username },
    { label: 'Apagar', danger: true, onSelect: () => setRemoving(u), disabled: !can(me, 'users.delete') || !canManage(u) || isRoot(u) || u.username === me?.username },
  ]

  async function setStatus(u: User, disable: boolean) {
    setStatusPending(true)
    try {
      const res = await api<{ disabledAt: string | null }>(`/v1/users/${encodeURIComponent(u.username)}/${disable ? 'disable' : 'enable'}`, { method: 'POST' })
      users.setData((d) => d && { data: d.data.map((x) => (x.username === u.username ? { ...x, disabledAt: res.disabledAt } : x)) })
      toast(disable ? `${u.username} desativada.` : `${u.username} reativada.`)
      setDisabling(null)
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setStatusPending(false)
    }
  }

  async function convert() {
    if (!converting) return
    setConvertPending(true)
    try {
      const res = await api<{ account: ServiceAccount; token: string }>('/v1/service-accounts', {
        method: 'POST',
        json: { name: centralName(converting.username), root_path: converting.root_path, description: `convertida da conta de usuário ${converting.username}` },
      })
      setConverting(null)
      setIssued(res)
      void centrals.reload({ silent: true })
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setConvertPending(false)
    }
  }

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
        description={only ? 'quem entrou pelo aegis e as contas antigas que ainda enviam backup.' : 'contas de usuários ou administradores.'}
        actions={
          <>
            <RefreshButton onClick={() => void users.reload()} pending={users.loading} />
            {!only && can(me, 'users.create') && <Button variant="primary" onClick={() => setEditing('new')}><IconPlus /> Novo usuário</Button>}
          </>
        }
        below={users.data && users.data.data.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchInput aria-label="Buscar usuário" placeholder="Buscar por nome, email ou pasta…" value={q} onValue={setQ} className="sm:max-w-sm" />
            {!only && <Select aria-label="Filtrar por nível" value={level} onChange={(e) => setLevel(e.target.value as Level | '')} className="sm:max-w-48">
              <option value="">Todos os níveis</option>
              <option value="user">{ROLE_LABEL.user}</option>
              <option value="admin">{ROLE_LABEL.admin}</option>
              <option value="superadmin">{ROLE_LABEL.superadmin}</option>
              <option value="custom">Personalizado</option>
            </Select>}
          </div>
        )}
      />

      {users.loading ? <Skeleton rows={4} /> : users.error ? <ErrorState error={users.error} onRetry={() => void users.reload()} /> : list.length === 0 ? (
        needle || level ? (
          <Empty title="Nenhum usuário com esse filtro" action={<Button onClick={() => { setQ(''); setLevel('') }}>Limpar filtros</Button>} />
        ) : (
          <Empty title="Nenhum usuário" action={!only && can(me, 'users.create') && <Button variant="primary" onClick={() => setEditing('new')}>Criar usuário</Button>} />
        )
      ) : (
        <>
          {paged.pager}
          <SortHeader sort={sort} onSort={sortBy} only={only} />
          <ul className="[&>li:nth-child(even)]:bg-surface-2 [&>li:nth-child(odd)]:bg-surface">
            {paged.rows.map((u) => (
              <UserRow key={u.id} user={u} only={only} isMe={u.username === me?.username} isCentral={centralNames.has(centralName(u.username))} locked={!canManage(u)} actions={actionsFor(u)} />
            ))}
          </ul>
        </>
      )}

      <UserDialog
        key={editing === 'new' ? 'new' : editing?.username ?? 'none'}
        target={editing}
        me={me}
        only={only}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          setEditing(null)
          toast(msg)
          void users.reload({ silent: true })
        }}
      />
      <ConfirmDialog open={!!converting} title="Converter para central" confirmLabel="Converter" pending={convertPending} onCancel={() => setConverting(null)} onConfirm={() => void convert()}>
        {converting && <>
          Cria a central <b className="font-mono">{centralName(converting.username)}</b> com a mesma pasta, <span className="font-mono">{converting.root_path}</span>, e mostra o token dela.
          {' '}A conta de usuário continua funcionando até você trocar o token na central; depois, apague-a.
        </>}
      </ConfirmDialog>
      {issued && <TokenDialog issued={issued} onClose={() => setIssued(null)} />}
      <ConfirmDialog open={!!disabling} title="Desativar conta" confirmLabel="Desativar" pending={statusPending} onCancel={() => setDisabling(null)} onConfirm={() => disabling && void setStatus(disabling, true)}>
        <b className="[overflow-wrap:anywhere]">{disabling?.username}</b> deixa de entrar no painel e de enviar backup na hora. Reativar devolve o acesso com o mesmo token.
      </ConfirmDialog>
      <ConfirmDialog open={!!removing} title="Apagar usuário" confirmLabel="Apagar" pending={removePending} onCancel={() => setRemoving(null)} onConfirm={() => void remove()}>
        Apagar <b className="[overflow-wrap:anywhere]">{removing?.username}</b>? {only && removing?.aegis ? 'Se ainda tiver acesso no Aegis, a conta volta na próxima entrada.' : 'O token dele para de funcionar na hora. Não dá para desfazer.'}
      </ConfirmDialog>
    </PullToRefresh>
  )
}

// colunas: as mesmas larguras no cabeçalho e nas linhas, para ficarem alinhados
const COLS = 'sm:grid sm:grid-cols-[15rem_8rem_minmax(0,1fr)_6rem] sm:items-center sm:gap-4'

/** Cabeçalho que ordena: clicar na coluna ordena por ela; de novo, inverte. */
function SortHeader({ sort, onSort, only }: { sort: { key: UserSortKey; dir: SortDir }; onSort: (k: UserSortKey) => void; only: boolean }) {
  const col = (key: UserSortKey, label: string) => {
    const on = sort.key === key
    return (
      <button
        type="button"
        onClick={() => onSort(key)}
        aria-label={`Ordenar por ${label}${on ? `, agora ${sort.dir === 'asc' ? 'crescente' : 'decrescente'}` : ''}`}
        className={cx('flex w-fit cursor-pointer items-center gap-1 px-1 text-left hover:bg-hover hover:text-hover-ink', on ? 'font-bold text-ink' : 'text-muted')}
      >
        {label}
        <span aria-hidden="true" className="w-3 text-[10px] text-link">{on ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
      </button>
    )
  }
  return (
    <div className="hidden pr-12 pb-1 text-xs sm:block">
      <div className={cx(COLS, 'px-4 [&>*:first-child]:ml-3')}>
        {col('name', 'nome')}
        {only ? <span className="px-1 text-muted">origem</span> : col('level', 'nível')}
        {col('path', 'pasta')}
        {col('status', 'status')}
      </div>
    </div>
  )
}

// A linha não é clicável: as ações ficam só nos três pontinhos.
function UserRow({ user: u, only, isMe, isCentral, locked, actions }: { user: User; only: boolean; isMe: boolean; isCentral: boolean; locked: boolean; actions: RowAction[] }) {
  // clicar no status = mesma ação (e mesmas travas) do Desativar/Reativar do menu
  const toggle = actions.find((x) => x.label === (u.disabledAt ? 'Reativar' : 'Desativar'))
  return (
    <li className="flex items-center gap-2 pr-2">
      <div
        aria-description={locked ? 'Só um superadmin pode alterar esta conta.' : undefined}
        className={cx('flex min-w-0 flex-1 flex-col gap-1 px-4 py-3', COLS, u.disabledAt && 'opacity-60')}
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* ">" marca a sua conta; a coluna existe em todas as linhas para os nomes ficarem alinhados */}
          <span className="w-2 shrink-0 font-bold text-link">
            {isMe && <Tip text="Esta é a sua conta, a que está logada agora." label="Sua conta">{'>'}</Tip>}
          </span>
          <Clip text={u.username} className={cx('font-bold', u.disabledAt && 'line-through')} />
        </span>
        <span className="flex items-center gap-1.5 text-sm"><Tier u={u} only={only} />{isCentral && <span className={cx(tag, 'text-muted')}>central</span>}</span>
        {/* pasta e email na mesma linha: todas as linhas ficam com a mesma altura */}
        <span className="flex min-w-0 items-center gap-x-4 text-sm text-muted">
          {u.root_path && <span className="flex min-w-0 items-center gap-1.5"><IconFolder className="size-3.5 shrink-0" aria-label="Pasta raiz" /><Clip copy text={u.root_path} className="font-mono text-xs" /></span>}
          {u.email && <span className="flex min-w-0 items-center gap-1.5"><IconMail className="size-3.5 shrink-0" aria-label="Email" /><Clip copy text={u.email} /></span>}
          {u.description && <Clip text={u.description} className="min-w-0 text-xs" />}
        </span>
        {/* no celular só aparece se inativa: não gasta uma linha por conta ativa */}
        <span className={cx(!u.disabledAt && 'hidden sm:block')}><Status active={!u.disabledAt} name={u.username} onToggle={toggle && !toggle.disabled ? toggle.onSelect : undefined} /></span>
      </div>
      <RowMenu label={`Opções de ${u.username}`} actions={actions} />
    </li>
  )
}

const ROOT = 'root'

type Choice = Role | 'custom'
const choiceOf = (u: User | null, perms: Permission[]): Choice => (u?.role === 'superadmin' ? 'superadmin' : presetOf(perms) ?? 'custom')
/** Bases que alguma marcada depende: ficam travadas enquanto a dependente estiver marcada. */
const lockedBases = (perms: Permission[]) => new Set(perms.map((p) => DEPENDS_ON[p]).filter(Boolean) as Permission[])

function UserDialog({ target, me, only, onClose, onSaved }: { target: User | 'new' | null; me: User | null; only: boolean; onClose: () => void; onSaved: (msg: string) => void }) {
  const isNew = target === 'new'
  const u = isNew ? null : target
  const isSuper = me?.role === 'superadmin'
  const isSelf = !!u && u.username === me?.username
  // pessoa nova começa só com o que o ator pode dar; senão o backend recusaria a criação
  const [perms, setPerms] = useState<Permission[]>(() => (u ? withDependencies(u.permissions) : defaultPermissions(me)))
  const [choice, setChoice] = useState<Choice>(() => choiceOf(u, perms))
  const offered = choicesFor(me)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const close = () => { setErrors({}); setFormError(null); onClose() }

  const pick = (c: Choice) => {
    setChoice(c)
    if (c === 'superadmin') setPerms([...PERMISSIONS])
    else if (c !== 'custom') setPerms([...PRESETS[c]])
  }
  const toggle = (k: Permission, on: boolean) => {
    const next = on ? withDependencies([...perms, k]) : perms.filter((p) => p !== k)
    setPerms(next)
    setChoice(presetOf(next) ?? 'custom')
  }
  const locked = lockedBases(perms)
  // travas que valem para todas as caixas já são explicadas no campo de cima; aqui só o motivo de cada caixa
  const allLocked = isSelf || choice === 'superadmin'
  const boxState = (k: Permission, soon?: boolean): { disabled: boolean; hint?: string } => {
    if (soon) return { disabled: true, hint: 'Ainda não existe na API.' }
    if (allLocked) return { disabled: true }
    // sem a permissão: não dá para marcar, mas dá para desmarcar (tirar nunca é escalar)
    if (!me?.permissions.includes(k) && !perms.includes(k)) return { disabled: true, hint: 'Você não tem essa permissão.' }
    if (locked.has(k)) return { disabled: true, hint: 'Outra marcada depende desta.' }
    return { disabled: false }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const val = (k: string) => String(f.get(k) ?? '').trim()
    const body: Record<string, unknown> = {}
    if (isNew) body.username = val('username')
    if (val('password')) body.password = String(f.get('password'))
    if (!isSelf && !only) {
      // personalizado guarda o papel de origem (ou "user") e a lista; atalho manda o papel e a lista dele
      body.role = choice === 'custom' ? (u && u.role !== 'superadmin' ? u.role : 'user') : choice
      if (choice !== 'superadmin') body.permissions = perms
    }
    if (!only && (val('email') || !isNew)) body.email = val('email')
    if (val('root_path') || !isNew) body.root_path = val('root_path')
    // edição: campos vazios que já estavam vazios não vão; a API não aceita string vazia
    for (const k of ['email', 'root_path']) if (!body[k]) delete body[k]
    // nota: vazia na edição apaga; na criação, só vai se tiver texto
    if (val('description') || !isNew) body.description = val('description') || null
    if (hasSecret(val('description'))) { setErrors({ description: NO_SECRET_MESSAGE }); return }

    setPending(true)
    setErrors({})
    setFormError(null)
    try {
      if (isNew) await api('/v1/users/register', { method: 'POST', json: body })
      else await api(`/v1/users/${encodeURIComponent(u!.username)}`, { method: 'PATCH', json: body })
      setErrors({})
      onSaved(isNew ? `Usuário ${String(body.username)} criado.` : `Usuário ${u!.username} atualizado.`)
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
      wide
      onClose={close}
      title={isNew ? 'Novo usuário' : `Editar ${u?.username ?? ''}`}
      footer={<><Button onClick={close}>Cancelar</Button><Button type="submit" form={formId} variant="primary" pending={pending}>{isNew ? 'Criar' : 'Salvar'}</Button></>}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" key={isNew ? 'new' : u?.username}>
        {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
        {isNew && (
          <Field label="Usuário" error={errors.username} help="Letras, números, _ e -. Não dá para mudar depois.">
            {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="username" required pattern="[a-zA-Z0-9_\-]+" autoCapitalize="none" spellCheck={false} autoComplete="off" />}
          </Field>
        )}
        {!only && <><Field label={isNew ? 'Senha' : 'Nova senha'} error={errors.password} help={isNew ? 'Pelo menos 6 caracteres.' : 'Pelo menos 6 caracteres. Deixe vazio para manter a atual.'}>
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="password" type="password" minLength={6} required={isNew} autoComplete="new-password" />}
        </Field>
        <Field label="Email (opcional)" error={errors.email}>
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="email" type="email" defaultValue={u?.email ?? ''} autoComplete="off" />}
        </Field></>}
        <Field label="Pasta raiz no Drive (opcional)" error={errors.root_path} help="Os uploads dessa conta ficam dentro dessa pasta.">
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="root_path" defaultValue={u?.root_path ?? ''} placeholder="ex.: clientes/acme" className="font-mono" spellCheck={false} autoComplete="off" />}
        </Field>
        </div>
        <Field label="Nota (opcional)" error={errors.description}>
          {(x) => <Input id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} name="description" defaultValue={u?.description ?? ''} maxLength={500} placeholder="ex.: central da matriz, contato João" autoComplete="off" />}
        </Field>
        {!only && <><Field
          label="Permissões"
          error={errors.role ?? errors.permissions}
          help="O atalho marca as caixas de um jeito pronto; mexer numa caixa vira personalizado."
          hint={u?.username === ROOT ? 'A conta root é sempre superadmin.' : isSelf ? 'Você não muda as próprias permissões.' : undefined}
        >
          {(x) => (
            <Select id={x.id} aria-describedby={x.describedBy} aria-invalid={x.invalid} value={choice} onChange={(e) => pick(e.target.value as Choice)} disabled={isSelf || u?.username === ROOT}>
              {(offered.includes('user') || choice === 'user') && <option value="user">Usuário: só envia arquivos</option>}
              {(offered.includes('admin') || choice === 'admin') && <option value="admin">Admin: painel e usuários</option>}
              {(isSuper || choice === 'superadmin') && <option value="superadmin">Superadmin: tudo, inclusive outros superadmins</option>}
              {choice === 'custom' && <option value="custom">Personalizado</option>}
            </Select>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.title} className="flex flex-col">
              <legend className="mb-1 text-xs font-bold text-muted uppercase">{g.title}</legend>
              {g.items.map((it) => {
                const st = boxState(it.key, it.soon)
                return (
                  <Checkbox
                    key={it.key}
                    label={it.label}
                    tip={[it.hint, st.hint].filter(Boolean).join(' ') || undefined}
                    checked={!it.soon && perms.includes(it.key)}
                    disabled={st.disabled}
                    onChange={(e) => toggle(it.key, e.target.checked)}
                  />
                )
              })}
            </fieldset>
          ))}
        </div></>}
      </form>
    </Dialog>
  )
}
