// Título da aba do navegador: "<onde estou> · uoe". Seção de página com seções vem antes da página.
const SECTIONS: Record<string, string> = {
  usuarios: 'usuários', centrais: 'centrais', chaves: 'chaves',
  retencao: 'retenção', alertas: 'alertas', aparencia: 'aparência',
}
const join = (...parts: string[]) => [...parts, 'uoe'].join(' · ')

/** route: as partes do endereço (useRoute); null = tela de login. */
export function pageTitle(route: string[] | null): string {
  if (!route) return join('entrar')
  const [page, sub] = route
  if (!page) return join('index')
  if (page === 'runs' && sub) return join(`execução ${sub}`)
  if (page === 'users') return join(SECTIONS.usuarios, 'contas')
  if (page === 'centrais') return join(SECTIONS.centrais, 'contas')
  if (page === 'aparencia') return join(SECTIONS.aparencia, 'config')
  if (page === 'contas' || page === 'config') return sub && SECTIONS[sub] ? join(SECTIONS[sub], page) : join(page)
  if (['rotator', 'auditoria', 'sobre'].includes(page)) return join(page)
  return join('não encontrada')
}
