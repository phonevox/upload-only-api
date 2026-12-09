import { useAuth, isAdmin } from './auth'
import { href, useRoute } from './router'
import { Button, cx, Empty, Skeleton } from './ui/ui'
import { IconLogout } from './ui/icons'
import { LoginPage } from './pages/Login'
import { RotatorPage } from './pages/Rotator'
import { RunPage } from './pages/Run'
import { ConfigPage } from './pages/Config'
import { UsersPage } from './pages/Users'

const NAV = [
  { path: '/', label: 'Rotator', match: (r: string[]) => r.length === 0 || r[0] === 'runs' },
  { path: '/config', label: 'Configuração', match: (r: string[]) => r[0] === 'config' },
  { path: '/users', label: 'Usuários', match: (r: string[]) => r[0] === 'users' },
]

export function App() {
  const { user, checking, logout } = useAuth()
  const route = useRoute()

  if (checking) return <main className="mx-auto max-w-5xl p-4"><Skeleton /></main>
  if (!user) return <LoginPage />

  if (!isAdmin(user)) {
    return (
      <main className="mx-auto max-w-md p-4">
        <Empty title="Sem acesso ao painel" action={<Button onClick={logout}>Sair</Button>}>
          O painel é só para admin e superadmin. A conta <b>{user.username}</b> é <b>{user.role}</b>.
        </Empty>
      </main>
    )
  }

  let page
  if (route.length === 0) page = <RotatorPage />
  else if (route[0] === 'runs' && route[1]) page = <RunPage id={route[1]} />
  else if (route[0] === 'config') page = <ConfigPage />
  else if (route[0] === 'users') page = <UsersPage />
  else page = <Empty title="Página não encontrada" action={<a className="text-accent underline" href={href('/')}>Ir para o início</a>} />

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
          <span className="hidden font-semibold sm:inline">Painel</span>
          <nav aria-label="Principal" className="-mx-1 flex min-w-0 flex-1 overflow-x-auto">
            {NAV.map((n) => {
              const active = n.match(route)
              return (
                <a
                  key={n.path}
                  href={href(n.path)}
                  aria-current={active ? 'page' : undefined}
                  className={cx('shrink-0 rounded-lg px-3 py-2 text-sm whitespace-nowrap', active ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:text-ink')}
                >
                  {n.label}
                </a>
              )
            })}
          </nav>
          <span className="hidden max-w-40 truncate text-sm text-muted md:inline" title={user.username}>{user.username}</span>
          <Button variant="ghost" onClick={logout} aria-label="Sair" className="px-2.5"><IconLogout /></Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-3 pt-5 pb-24 sm:px-4 sm:pb-10">{page}</main>
    </>
  )
}
