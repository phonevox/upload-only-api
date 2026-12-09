import { useSyncExternalStore } from 'react'

// Rotas por hash (#/users, #/runs/<id>): funciona em qualquer servidor estático, sem configurar fallback.
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const read = () => window.location.hash.replace(/^#/, '') || '/'

export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, read)
  return path.split('?')[0].split('/').filter(Boolean)
}

export const href = (path: string) => `#${path}`
