import { useSyncExternalStore } from 'react'

// Rotas de verdade (/accounts/users), não mais por hash. O nginx devolve o index.html para
// qualquer caminho que não seja /v1/ ou arquivo (try_files), então recarregar a página funciona.
const NAV_EVENT = 'uoe:navigate'
const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb)
  window.addEventListener(NAV_EVENT, cb)
  return () => {
    window.removeEventListener('popstate', cb)
    window.removeEventListener(NAV_EVENT, cb)
  }
}
const read = () => window.location.pathname || '/'

export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, read)
  return path.split('/').filter(Boolean)
}

export const href = (path: string) => path

/** Vai para um caminho do painel sem recarregar a página. */
export function navigate(path: string, { replace = false } = {}) {
  if (path === window.location.pathname) return
  window.history[replace ? 'replaceState' : 'pushState'](null, '', path)
  window.dispatchEvent(new Event(NAV_EVENT))
  if (!replace) window.scrollTo(0, 0)
}

// endereços antigos (#/contas/centrais) → novos (/accounts/centrals)
const PAGES: Record<string, string> = { contas: 'accounts', config: 'settings', auditoria: 'audit', sobre: 'about' }
const SECTIONS: Record<string, string> = {
  usuarios: 'users', centrais: 'centrals', chaves: 'keys',
  retencao: 'retention', alertas: 'alerts', aparencia: 'appearance',
}
const SHORTCUTS: Record<string, string> = { users: '/accounts/users', centrais: '/accounts/centrals', aparencia: '/settings/appearance' }

export function fromLegacy(path: string): string {
  const [page, sub, ...rest] = path.split('/').filter(Boolean)
  if (!page) return '/'
  if (SHORTCUTS[page] && !sub) return SHORTCUTS[page]
  const p = PAGES[page] ?? page
  const s = sub && PAGES[page] ? SECTIONS[sub] ?? sub : sub
  return '/' + [p, s, ...rest].filter(Boolean).join('/')
}

/**
 * Liga o roteador: converte um link antigo com # (#/sobre → /about) e faz os <a href="/...">
 * do painel trocarem de página sem recarregar. Links externos, /v1/, nova aba e ctrl/cmd+clique
 * seguem o comportamento normal do navegador.
 */
export function startRouter() {
  const hash = window.location.hash
  if (hash.startsWith('#/')) window.history.replaceState(null, '', fromLegacy(hash.slice(1)))
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as Element | null)?.closest?.('a')
    const to = a?.getAttribute('href')
    if (!a || !to || !to.startsWith('/') || to.startsWith('//') || to.startsWith('/v1/') || a.target === '_blank' || a.hasAttribute('download')) return
    e.preventDefault()
    navigate(to)
  })
}
