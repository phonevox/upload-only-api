import { SectionedPage } from '../ui/ui'
import { AppearancePage } from './Appearance'
import { RetentionPage } from './Retention'

/** Retenção (do sistema) e aparência (sua) numa página só, cada uma na sua seção. */
export const ConfigPage = ({ section }: { section?: string }) => (
  <SectionedPage
    title="config"
    base="/config"
    current={section}
    sections={[
      { id: 'retencao', label: 'retenção', node: <RetentionPage /> },
      { id: 'aparencia', label: 'aparência', node: <AppearancePage /> },
    ]}
  />
)
