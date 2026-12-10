import { useAuth } from '../auth'
import { can } from '../permissions'
import { SectionedPage } from '../ui/ui'
import { AlertsPage } from './Alerts'
import { AppearancePage } from './Appearance'
import { RetentionPage } from './Retention'

/** Retenção e alertas (do sistema) e aparência (sua) numa página só, cada uma na sua seção. */
export function ConfigPage({ section }: { section?: string }) {
  const { user } = useAuth()
  const sections = [
    can(user, 'panel.view') && { id: 'retencao', label: 'retenção', node: <RetentionPage /> },
    can(user, 'panel.view') && { id: 'alertas', label: 'alertas', node: <AlertsPage /> },
    { id: 'aparencia', label: 'aparência', node: <AppearancePage /> },
  ].filter((s) => !!s)
  return <SectionedPage title="config" base="/config" current={sections.some((s) => s.id === section) ? section : undefined} sections={sections} />
}
