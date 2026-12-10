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
    can(user, 'panel.view') && { id: 'retention', label: 'retenção', node: <RetentionPage /> },
    can(user, 'panel.view') && { id: 'alerts', label: 'alertas', node: <AlertsPage /> },
    { id: 'appearance', label: 'aparência', node: <AppearancePage /> },
  ].filter((s) => !!s)
  return <SectionedPage title="config" base="/settings" current={sections.some((s) => s.id === section) ? section : undefined} sections={sections} />
}
