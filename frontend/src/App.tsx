import { useAuth, isAdmin } from './auth'
import { href, useRoute } from './router'
import { useAppearance } from './appearance'
import { Button, cx, Empty, Skeleton } from './ui/ui'
import { LoginPage } from './pages/Login'
import { RotatorPage } from './pages/Rotator'
import { RunPage } from './pages/Run'
import { ConfigPage } from './pages/Config'
import { UsersPage } from './pages/Users'
import { AppearancePage } from './pages/Appearance'

const NAV = [
  { path: '/', label: 'rotator', match: (r: string[]) => r.length === 0 || r[0] === 'runs' },
  { path: '/config', label: 'config', match: (r: string[]) => r[0] === 'config' },
  { path: '/users', label: 'usuários', match: (r: string[]) => r[0] === 'users' },
  { path: '/aparencia', label: 'aparência', match: (r: string[]) => r[0] === 'aparencia' },
]

const MODE_LABEL = { system: 'sistema', dark: 'escuro', light: 'claro' } as const

const Credit = () => (
  <footer className="mx-auto max-w-[1100px] px-4 pb-24 text-xs text-muted sm:pb-8">
    visual inspirado no cgit do <a className="text-link hover:bg-hover hover:text-hover-ink hover:underline" href="https://git.symlinx.net/daccfiles" target="_blank" rel="noopener">dacctal</a>
  </footer>
)

export function App() {
  const { user, checking, logout } = useAuth()
  const { active, cycleMode } = useAppearance()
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
  else if (route[0] === 'aparencia') page = <AppearancePage />
  else page = <Empty title="Página não encontrada" action={<a className="text-link hover:bg-hover hover:text-hover-ink hover:underline" href={href('/')}>[ir para o início]</a>} />

  const mode = MODE_LABEL[active.mode]
  return (
    <>
      <div className="mx-auto max-w-[1100px] px-4 pt-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[34px] leading-none font-bold">uoe<span className="text-link">/</span>painel</p>
            <p className="mt-1.5 text-muted">upload-only-api · drive · rotator de backups</p>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-muted">
            <span className="max-w-48 truncate" title={user.username}>{user.username} <span className="text-ink">[{user.role}]</span></span>
            <Button variant="ghost" onClick={() => void cycleMode()} aria-label={`Modo do tema: ${mode}. Trocar`}>[{mode}]</Button>
            <Button variant="ghost" onClick={logout}>[sair]</Button>
          </div>
        </header>
        <nav aria-label="Principal" className="mt-6 flex flex-wrap gap-1 bg-nav p-1">
          {NAV.map((n) => {
            const active = n.match(route)
            return (
              <a
                key={n.path}
                href={href(n.path)}
                aria-current={active ? 'page' : undefined}
                className={cx('px-3 py-1.5 text-[15px] whitespace-nowrap hover:underline', active ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-hover hover:text-hover-ink')}
              >
                {n.label}
              </a>
            )
          })}
        </nav>
      </div>
      <main className="mx-auto max-w-[1100px] px-4 pt-7 pb-10">{page}</main>
      <Credit />
    </>
  )
}
