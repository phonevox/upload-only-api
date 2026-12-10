// Título da aba do navegador: "<onde estou> · uoe". Seção de página com seções vem antes da página.
const PAGES: Record<string, string> = { rotator: 'rotator', accounts: 'contas', audit: 'auditoria', settings: 'config', about: 'sobre' }
const SECTIONS: Record<string, string> = {
  users: 'usuários', centrals: 'centrais', keys: 'chaves',
  retention: 'retenção', alerts: 'alertas', appearance: 'aparência',
}
const join = (...parts: string[]) => [...parts, 'uoe'].join(' · ')

/** route: as partes do endereço (useRoute); null = tela de login. */
export function pageTitle(route: string[] | null): string {
  if (!route) return join('entrar')
  const [page, sub] = route
  if (!page) return join('index')
  if (page === 'runs' && sub) return join(`execução ${sub}`)
  if (!PAGES[page]) return join('não encontrada')
  return sub && SECTIONS[sub] ? join(SECTIONS[sub], PAGES[page]) : join(PAGES[page])
}
