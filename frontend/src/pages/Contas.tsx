import { SectionedPage } from '../ui/ui'
import { CentraisPage } from './Centrais'
import { UsersPage } from './Users'

/** Pessoas e centrais numa página só, cada uma na sua seção. */
export const ContasPage = ({ section }: { section?: string }) => (
  <SectionedPage
    title="contas"
    base="/contas"
    current={section}
    sections={[
      { id: 'usuarios', label: 'usuários', node: <UsersPage /> },
      { id: 'centrais', label: 'centrais', node: <CentraisPage /> },
    ]}
  />
)
