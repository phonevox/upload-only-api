const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })

export const formatDateTime = (iso: string | null) => (iso ? dateTime.format(new Date(iso)) : '—')

/** "há 5 min", "ontem"... (o valor exato vai no title/tooltip). */
export function formatRelative(iso: string | null, now = Date.now()) {
  if (!iso) return '—'
  const s = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 45) return 'agora'
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}

export function formatDuration(from: string | null, to: string | null) {
  if (!from || !to) return '—'
  const s = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${s % 60}s`
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
