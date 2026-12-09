/** O worker manda sinal a cada 15s; sem sinal há mais de 30s, ele provavelmente caiu (em 2 min a execução vira interrompida). */
export const SILENT_MS = 30_000

export function workerSilent(r: { status: string; heartbeatAt?: string | null }, now = new Date()): boolean {
  return r.status === 'running' && !!r.heartbeatAt && now.getTime() - new Date(r.heartbeatAt).getTime() > SILENT_MS
}
