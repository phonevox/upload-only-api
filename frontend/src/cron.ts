// Tradução entre cron e um agendamento "humano" (todo dia / dias da semana / a cada N horas).
// O que não cabe nessas formas fica só no modo avançado (cron cru).

export type SimpleCron =
  | { kind: 'daily' | 'weekly'; time: string; days: number[] }
  | { kind: 'hourly'; every: number; minute: number }

export const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

const int = (s: string, min: number, max: number) => (/^\d{1,2}$/.test(s) && +s >= min && +s <= max ? +s : null)
const pad = (n: number) => String(n).padStart(2, '0')

function parseDays(field: string): number[] | null {
  const out = new Set<number>()
  for (const part of field.split(',')) {
    const [a, b] = part.split('-')
    const from = int(a, 0, 7)
    const to = b === undefined ? from : int(b, 0, 7)
    if (from === null || to === null || to < from) return null
    for (let d = from; d <= to; d++) out.add(d % 7)
  }
  return [...out].sort((x, y) => x - y)
}

const consecutive = (days: number[]) => days.length >= 3 && days.every((d, i) => i === 0 || d === days[i - 1] + 1)

export function parseCron(cron: string): SimpleCron | null {
  const f = cron.trim().split(/\s+/)
  if (f.length !== 5 || f[2] !== '*' || f[3] !== '*') return null
  const [m, h, , , dow] = f
  const minute = int(m, 0, 59)
  if (minute === null) return null
  const every = /^\*\/(\d{1,2})$/.exec(h)
  if (every) {
    const n = int(every[1], 1, 23)
    return n !== null && dow === '*' ? { kind: 'hourly', every: n, minute } : null
  }
  const hour = int(h, 0, 23)
  if (hour === null) return null
  const time = `${pad(hour)}:${pad(minute)}`
  if (dow === '*') return { kind: 'daily', time, days: [] }
  const days = parseDays(dow)
  return days ? { kind: 'weekly', time, days } : null
}

export function buildCron(s: SimpleCron): string {
  if (s.kind === 'hourly') return `${s.minute} */${s.every} * * *`
  const [h, m] = s.time.split(':').map(Number)
  const days = [...s.days].sort((a, b) => a - b)
  const dow = s.kind === 'daily' || days.length === 0 || days.length === 7 ? '*' : consecutive(days) ? `${days[0]}-${days[days.length - 1]}` : days.join(',')
  return `${m} ${h} * * ${dow}`
}

/** Frase em português para o cron; o próprio cron quando não dá para traduzir. */
export function describeCron(cron: string): string {
  const s = parseCron(cron)
  if (!s) return cron
  if (s.kind === 'hourly') return (s.every === 1 ? 'a cada hora' : `a cada ${s.every} horas`) + (s.minute ? `, no minuto ${s.minute}` : '')
  if (s.kind === 'daily') return `todo dia às ${s.time}`
  const names = consecutive(s.days) ? `${WEEKDAYS[s.days[0]]} a ${WEEKDAYS[s.days[s.days.length - 1]]}` : s.days.map((d) => WEEKDAYS[d]).join(', ')
  return `${names} às ${s.time}`
}
