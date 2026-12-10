import { useAuth } from '../auth'
import { can } from '../permissions'
import { SectionedPage } from '../ui/ui'
import { CentraisPage } from './Centrais'
import { ChavesPage } from './Chaves'
import { UsersPage } from './Users'

/** Pessoas, centrais e chaves de provisionamento numa página só, cada uma na sua seção. */
export function ContasPage({ section }: { section?: string }) {
  const { user } = useAuth()
  const sections = [
    can(user, 'users.list') && { id: 'usuarios', label: 'usuários', node: <UsersPage /> },
    can(user, 'panel.view') && { id: 'centrais', label: 'centrais', node: <CentraisPage /> },
    can(user, 'panel.view') && { id: 'chaves', label: 'chaves', node: <ChavesPage /> },
  ].filter((s) => !!s)
  return <SectionedPage title="contas" base="/contas" current={sections.some((s) => s.id === section) ? section : undefined} sections={sections} />
}
