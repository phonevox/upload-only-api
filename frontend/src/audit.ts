// Ações da auditoria em português, para a tabela do painel.
const LABELS: Record<string, string> = {
  'user.create': 'criou conta',
  'user.update': 'editou conta',
  'user.delete': 'apagou conta',
  'auth.login': 'entrou no painel',
  'service.create': 'criou central',
  'service.update': 'editou central',
  'service.token': 'gerou token novo',
  'service.revoke': 'revogou central',
  'service.restore': 'reativou central',
  'service.delete': 'apagou central',
  'retention.update': 'mudou a retenção',
  'rotator.request': 'pediu execução',
  'rotator.run': 'execução do rotator',
  upload: 'enviou arquivo',
}

export const actionLabel = (action: string) => LABELS[action] ?? action

export const AUDIT_CATEGORIES = [
  { id: '', label: 'tudo' },
  { id: 'upload', label: 'uploads' },
  { id: 'rotator', label: 'rotator' },
  { id: 'services', label: 'centrais' },
  { id: 'users', label: 'pessoas' },
  { id: 'auth', label: 'logins' },
  { id: 'retention', label: 'retenção' },
] as const
