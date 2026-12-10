// Ações da auditoria em português, para a tabela do painel.
const LABELS: Record<string, string> = {
  'user.create': 'criou conta',
  'user.update': 'editou conta',
  'user.delete': 'apagou conta',
  'auth.login': 'login',
  'service.create': 'criou central',
  'service.update': 'editou central',
  'service.token': 'gerou token novo',
  'service.revoke': 'revogou central',
  'service.restore': 'reativou central',
  'service.delete': 'apagou central',
  'retention.update': 'mudou a retenção',
  'rotator.request': 'pediu execução',
  'rotator.run': 'execução do rotator',
  upload: 'upload',
  'auth.logout': 'logout',
  'service.key.create': 'criou chave de provisionamento',
  'service.key.update': 'editou chave de provisionamento',
  'service.key.revoke': 'revogou chave de provisionamento',
  'service.key.delete': 'apagou chave de provisionamento',
  'auth.session_expired': 'sessão expirou',
  'user.disable': 'desativou conta',
  'user.enable': 'reativou conta',
  'alerts.update': 'mudou os alertas',
  'alerts.test': 'testou os alertas',
}

export type ActionTone = 'success' | 'info' | 'danger' | 'neutral'
/** Cor do selo da ação: criar/reativar verde, apagar/revogar vermelho, o resto que muda algo azul. */
export function actionTone(action: string): ActionTone {
  const verb = action.split('.').pop() ?? action
  if (verb === 'create' || verb === 'restore') return 'success'
  if (verb === 'delete' || verb === 'revoke') return 'danger'
  if (['update', 'token', 'request', 'run', 'login', 'upload'].includes(verb)) return 'info'
  return 'neutral'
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

// ---------- Detalhes de um evento ----------
// Nomes de campo e chave em português; o que não estiver aqui aparece como veio.
const FIELD_LABELS: Record<string, string> = {
  description: 'descrição',
  displayName: 'nome de exibição',
  root_path: 'pasta',
  email: 'email',
  role: 'papel',
  password: 'senha',
  rotatePeriodDays: 'dias de retenção',
  keepLastFile: 'manter o mais recente',
  clientsFolderId: 'pasta dos clientes',
  configurationFolderName: 'pasta de configuração',
  manualRotate: 'outras pastas de backup',
  schedulerEnabled: 'rotação automática',
  cronSchedule: 'horário da rotação',
  concurrency: 'concorrência',
  reason: 'motivo',
  error: 'erro',
  filename: 'arquivo',
  size: 'tamanho (bytes)',
  dryRun: 'simulação',
  status: 'situação',
  pastas: 'pastas',
  vencidos: 'vencidos',
  apagados: 'apagados',
  falhas: 'falhas',
  account: 'conta',
  tokenPrefix: 'início do token',
  workersOnline: 'workers online',
}
const label = (k: string) => FIELD_LABELS[k] ?? k

export type Change = { field: string; from?: unknown; to?: unknown; note?: string }
export type Detail = { key: string; value: unknown }

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Separa `changes` ({campo: {from, to}} ou um aviso como "alterada") do resto, achatado em chave.subchave. */
export function splitDetails(details: Record<string, unknown> | null | undefined): { changes: Change[]; rest: Detail[] } {
  const changes: Change[] = []
  const rest: Detail[] = []
  if (!details) return { changes, rest }
  const flatten = (obj: Record<string, unknown>, prefix: string) => {
    for (const [k, v] of Object.entries(obj)) {
      if (isPlain(v)) flatten(v, `${prefix}${k}.`)
      else rest.push({ key: prefix ? `${prefix}${k}` : label(k), value: v })
    }
  }
  for (const [k, v] of Object.entries(details)) {
    if (k === 'changes' && isPlain(v)) {
      for (const [field, c] of Object.entries(v)) {
        changes.push(isPlain(c) && ('from' in c || 'to' in c) ? { field: label(field), from: c.from, to: c.to } : { field: label(field), note: String(c) })
      }
    } else if (isPlain(v)) flatten(v, `${k}.`)
    else rest.push({ key: label(k), value: v })
  }
  return { changes, rest }
}

/** Valor de detalhe em texto: vazio vira "(vazio)", booleano vira sim/não, lista vira "a, b". */
export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(vazio)'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (Array.isArray(v)) return v.length ? v.map((x) => (isPlain(x) ? JSON.stringify(x) : String(x))).join(', ') : '(vazio)'
  if (isPlain(v)) return JSON.stringify(v)
  return String(v)
}
