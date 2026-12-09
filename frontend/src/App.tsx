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
import { AboutPage } from './pages/About'
import { HomePage } from './pages/Home'
import { CentraisPage } from './pages/Centrais'
import { AuditPage } from './pages/Audit'

const NAV = [
  { path: '/', label: 'index', match: (r: string[]) => r.length === 0 },
  { path: '/rotator', label: 'rotator', match: (r: string[]) => r[0] === 'rotator' || r[0] === 'runs' },
  { path: '/config', label: 'retenção', match: (r: string[]) => r[0] === 'config' },
  { path: '/users', label: 'usuários', match: (r: string[]) => r[0] === 'users' },
  { path: '/centrais', label: 'centrais', match: (r: string[]) => r[0] === 'centrais' },
  { path: '/auditoria', label: 'auditoria', match: (r: string[]) => r[0] === 'auditoria' },
  { path: '/aparencia', label: 'aparência', match: (r: string[]) => r[0] === 'aparencia' },
  { path: '/sobre', label: 'sobre', match: (r: string[]) => r[0] === 'sobre' },
]

const MODE_LABEL = { system: 'sistema', dark: 'escuro', light: 'claro' } as const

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
  if (route.length === 0) page = <HomePage />
  else if (route[0] === 'rotator') page = <RotatorPage />
  else if (route[0] === 'runs' && route[1]) page = <RunPage id={route[1]} />
  else if (route[0] === 'config') page = <ConfigPage />
  else if (route[0] === 'users') page = <UsersPage />
  else if (route[0] === 'centrais') page = <CentraisPage />
  else if (route[0] === 'auditoria') page = <AuditPage />
  else if (route[0] === 'aparencia') page = <AppearancePage />
  else if (route[0] === 'sobre') page = <AboutPage />
  else page = <Empty title="Página não encontrada" action={<a className="link" href={href('/')}>[ir para o início]</a>} />

  const mode = MODE_LABEL[active.mode]
  return (
    <>
      {/* cabeçalho no estilo cgit: título, régua, subtítulo; abas numa faixa de ponta a ponta com a sessão à direita */}
      <header className="mx-auto max-w-[1100px] px-4 pt-6 pb-4">
        <p className="border-b border-line pb-2 text-[28px] leading-none">uoe<span className="text-link">/</span>painel</p>
        <p className="mt-2 text-xs text-muted">upload-only-api · drive · rotator de backups</p>
      </header>
      <div className="mx-auto max-w-[1100px] px-4">
        <nav aria-label="Principal" className="flex flex-wrap items-center gap-1 bg-nav p-1">
          {NAV.map((n) => {
            const active = n.match(route)
            return (
              <a
                key={n.path}
                href={href(n.path)}
                aria-current={active ? 'page' : undefined}
                className={cx('px-3 py-1.5 whitespace-nowrap hover:underline', active ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-hover hover:text-hover-ink')}
              >
                {n.label}
              </a>
            )
          })}
          <span className="ml-auto flex flex-wrap items-center gap-1 text-muted">
            <span className="max-w-48 truncate px-1" title={`${user.username} (${user.role})`}>{user.username}</span>
            <Button variant="ghost" onClick={() => void cycleMode()} aria-label={`Modo do tema: ${mode}. Trocar`}>[{mode}]</Button>
            <Button variant="ghost" onClick={logout}>[sair]</Button>
          </span>
        </nav>
      </div>
      <main className="mx-auto max-w-[1100px] px-4 pt-8 pb-24 sm:pb-10">{page}</main>
    </>
  )
}
