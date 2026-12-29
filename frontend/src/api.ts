// Cliente da API: injeta o token, traduz erros do backend para mensagens e erros por campo.

const TOKEN_KEY = 'panel.token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export class ApiError extends Error {
  status: number
  fields: Record<string, string>
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

/** Formato de erro do zod (`err.format()`): { _errors: [], campo: { _errors: [...] } } */
type ZodFormatted = { _errors?: string[] } & Record<string, unknown>

function fieldErrors(formatted: ZodFormatted): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(formatted)) {
    if (key === '_errors') continue
    const first = (value as ZodFormatted)?._errors?.[0]
    if (first) out[key] = first
  }
  return out
}

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Sua sessão expirou; entre de novo.',
  403: 'Você não tem permissão para isso.',
  404: 'Isso não existe mais, ou nunca existiu.',
  409: 'Alguém mudou isso antes de você; atualize e tente de novo.',
}

/** Disparado em 401: o app volta para o login. `detail.expired`: a sessão do painel venceu. */
export const UNAUTHORIZED_EVENT = 'panel:unauthorized'

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init
  const headers = new Headers(rest.headers)
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (json !== undefined) headers.set('Content-Type', 'application/json')

  let res: Response
  try {
    res = await fetch(path, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, 'Não deu para falar com o servidor; confira sua conexão.')
  }

  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (res.ok) return body as T

  if (res.status === 401 && token) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { expired: body?.code === 'session_expired' } }))
  const raw = body?.error ?? body?.message
  if (raw && typeof raw === 'object') {
    const fields = fieldErrors(raw as ZodFormatted)
    const general = (raw as ZodFormatted)._errors?.[0]
    throw new ApiError(res.status, general ?? 'Revise os campos destacados.', fields)
  }
  throw new ApiError(res.status, typeof raw === 'string' ? raw : STATUS_MESSAGES[res.status] ?? `Erro inesperado (${res.status}).`)
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

// ---- Tipos das respostas do backend ----

export type Role = 'user' | 'admin' | 'superadmin'
export interface User { id: number; username: string; email: string | null; role: Role; root_path: string | null; appearance?: unknown; permissions: string[]; custom: boolean; description?: string | null; disabledAt?: string | null; aegis?: boolean }

/** Como se entra no painel (GET /v1/panel/aegis). only: só pelo Aegis, sem usuário e senha. */
export interface LoginModes { enabled: boolean; only: boolean }

export interface RotatorConfig {
  schedulerEnabled: boolean
  cronSchedule: string
  rotatePeriodDays: number
  keepLastFile: boolean
  clientsFolderId: string | null
  configurationFolderName: string
  manualRotate: { id: string; name: string }[]
  concurrency: number
}

/** Conta de serviço (uma central): o token só aparece ao criar ou gerar um novo. */
export interface ServiceAccount {
  id: number
  name: string
  /** Nome amigável, opcional; o name continua sendo a chave. */
  displayName: string | null
  root_path: string
  description: string | null
  tokenPrefix: string
  createdAt: string
  createdBy: string
  lastUsedAt: string | null
  revokedAt: string | null
}

/** Alertas das centrais (GET /v1/alerts). */
export interface CentralAlerts {
  stale: { name: string; displayName: string | null; lastUsedAt: string | null; never: boolean }[]
  multiIp: { name: string; displayName: string | null; ips: string[] }[]
  staleHours: number
  ipWindowDays: number
}

/** Configuração dos alertas; o webhook nunca vem, só se ele existe. */
export interface AlertConfig {
  staleEnabled: boolean
  multiIpEnabled: boolean
  discordEnabled: boolean
  webhookSet: boolean
  staleHours: number
  ipWindowDays: number
  sendTime: string
  lastSentDay: string | null
}

/** Chave de provisionamento: a central a usa (pvx autobackup) para criar a própria conta. Só cria centrais. */
export interface ProvisioningKey {
  id: number
  name: string
  description: string | null
  tokenPrefix: string
  createdAt: string
  createdBy: string
  lastUsedAt: string | null
  revokedAt: string | null
}

/** Um evento do registro de auditoria. actor null: login com usuário inexistente ou token recusado. */
export interface AuditEvent {
  id: number
  at: string
  actorType: 'user' | 'service' | 'system'
  actor: string | null
  action: string
  target: string | null
  ok: boolean
  ip: string | null
  details: Record<string, unknown> | null
}

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted'
export interface RunSummary {
  id: string
  source: 'cron' | 'http'
  status: RunStatus
  requestedDryRun: boolean
  dryRun: boolean | null
  workerId: string | null
  /** último sinal do worker durante a execução */
  heartbeatAt?: string | null
  queuedAt: string
  startedAt: string | null
  finishedAt: string | null
  rotables: number
  expiredCount: number
  deletedCount: number
  anchoredCount: number
  failureCount: number
  error: string | null
}

export interface FolderSummary {
  rotableId: string
  rotableName: string
  total: number
  expired: number
  active: number
  anchored: number
  anchoredFileName: string | null
  expectedCount: number
}
export interface RunResult {
  folders: FolderSummary[]
  expired: { folder: string; fileId: string; fileName: string; createdTime: string }[]
  anchored: { folder: string; fileName: string }[]
  failures: { stage: string; target: string; message: string }[]
}
export interface RunDetail extends RunSummary { result: RunResult | null }

export interface WorkerInfo { id: string; startedAt: string; lastSeenAt: string; masterDryRun: boolean; cronSchedule: string | null }
export interface RotatorStatus { workers: WorkerInfo[]; running: RunSummary | null; queued: RunSummary[]; lastRun: RunSummary | null }
