import { useState, type ReactNode } from 'react'
import { buildCron, describeCron, parseCron, WEEKDAYS, type SimpleCron } from '../cron'
import { cx, Field, Input, Select } from '../ui/ui'

const EVERY = [1, 2, 3, 4, 6, 8, 12]
type Freq = 'daily' | 'weekly' | 'hourly'

/**
 * Horário do agendamento. Modo simples (todo dia / dias da semana / a cada N horas) por padrão;
 * "editar em cron" abre o campo cru. Cron que não cabe no simples já abre no avançado.
 */
export function CronField({ value, onChange, error, extra }: { value: string; onChange: (cron: string) => void; error?: string; extra?: ReactNode }) {
  const simple = parseCron(value)
  const [advanced, setAdvanced] = useState(() => !simple)
  const toggle = (
    <button type="button" onClick={() => setAdvanced((a) => !a)} disabled={advanced && !simple} className="text-link hover:bg-hover hover:text-hover-ink hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-link">
      [{advanced ? 'voltar ao simples' : 'editar em cron'}]
    </button>
  )

  if (advanced || !simple) {
    return (
      <Field
        label="Horário (cron)"
        error={error}
        hint={<>{simple ? <>Ou seja, {describeCron(value)}. </> : <>Escreva em cron, no fuso horário do worker; por exemplo, <code>30 7 * * *</code> roda todo dia às 07:30. </>}{extra} {toggle}</>}
      >
        {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono sm:max-w-xs" spellCheck={false} autoComplete="off" />}
      </Field>
    )
  }

  const set = (next: SimpleCron) => onChange(buildCron(next))
  const time = simple.kind === 'hourly' ? '03:00' : simple.time
  const changeFreq = (k: Freq) =>
    set(k === 'hourly' ? { kind: 'hourly', every: 6, minute: 0 } : { kind: k, time, days: k === 'weekly' ? [1, 2, 3, 4, 5] : [] })

  return (
    <Field label="Horário" error={error} hint={<>No fuso horário do worker (em cron: <code>{value}</code>). {extra} {toggle}</>}>
      {(f) => (
        <div className="flex flex-wrap items-center gap-2">
          <Select id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={simple.kind} onChange={(e) => changeFreq(e.target.value as Freq)} className="!w-auto">
            <option value="daily">todo dia</option>
            <option value="weekly">em dias da semana</option>
            <option value="hourly">a cada N horas</option>
          </Select>
          {simple.kind === 'weekly' && (
            <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-1">
              {WEEKDAYS.map((name, d) => {
                const on = simple.days.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => (on && simple.days.length === 1 ? undefined : set({ ...simple, days: on ? simple.days.filter((x) => x !== d) : [...simple.days, d] }))}
                    className={cx('h-9 px-2.5 hover:underline', on ? 'bg-accent text-accent-ink' : 'bg-surface text-muted hover:bg-hover hover:text-hover-ink')}
                  >
                    {name}
                  </button>
                )
              })}
            </div>
          )}
          {simple.kind === 'hourly' ? (
            <Select aria-label="Intervalo" value={simple.every} onChange={(e) => set({ ...simple, every: +e.target.value })} className="!w-auto">
              {(EVERY.includes(simple.every) ? EVERY : [...EVERY, simple.every].sort((a, b) => a - b)).map((n) => <option key={n} value={n}>{n === 1 ? 'toda hora' : `a cada ${n} horas`}</option>)}
            </Select>
          ) : (
            <>
              <span className="text-muted">às</span>
              <Input type="time" aria-label="Hora" value={simple.time} onChange={(e) => e.target.value && set({ ...simple, time: e.target.value })} className="!w-auto font-mono" />
            </>
          )}
        </div>
      )}
    </Field>
  )
}
