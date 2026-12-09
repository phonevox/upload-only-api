import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { api, ApiError, errorText, type RotatorConfig, type RotatorStatus } from '../api'
import { useResource } from '../useResource'
import { Alert, Button, Card, Checkbox, ErrorState, Field, Input, PageHeader, PullToRefresh, RefreshButton, Skeleton, useToast } from '../ui/ui'
import { IconPlus, IconTrash } from '../ui/icons'

const DRIVE_ID = /^[\w-]{10,}$/

export function ConfigPage() {
  const config = useResource<RotatorConfig>('/v1/rotator/config')
  const status = useResource<RotatorStatus>('/v1/rotator/status')

  return (
    <PullToRefresh onRefresh={() => Promise.all([config.reload(), status.reload()])}>
      <PageHeader
        title="Configuração do rotator"
        description="Vale para todos os workers. Eles aplicam a mudança em poucos segundos."
        actions={<RefreshButton onClick={() => void config.reload()} pending={config.loading} />}
      />
      {config.loading ? <Skeleton rows={5} /> : config.error || !config.data ? (
        <ErrorState error={config.error} onRetry={() => void config.reload()} />
      ) : (
        // key: recarregar descarta o rascunho e recomeça do valor salvo
        <ConfigForm key={JSON.stringify(config.data)} saved={config.data} status={status.data} onSaved={(c) => config.setData(c)} />
      )}
    </PullToRefresh>
  )
}

type Draft = Omit<RotatorConfig, 'clientsFolderId' | 'rotatePeriodDays' | 'concurrency'> & {
  clientsFolderId: string
  rotatePeriodDays: string
  concurrency: string
}
const toDraft = (c: RotatorConfig): Draft => ({ ...c, clientsFolderId: c.clientsFolderId ?? '', rotatePeriodDays: String(c.rotatePeriodDays), concurrency: String(c.concurrency) })

/** Validação local (o backend valida de novo; os erros dele também aparecem por campo). */
function validate(d: Draft) {
  const e: Record<string, string> = {}
  if (d.clientsFolderId && !DRIVE_ID.test(d.clientsFolderId)) e.clientsFolderId = 'ID de pasta do Drive inválido.'
  const days = Number(d.rotatePeriodDays)
  if (!Number.isInteger(days) || days < 1) e.rotatePeriodDays = 'Use um número inteiro a partir de 1.'
  const conc = Number(d.concurrency)
  if (!Number.isInteger(conc) || conc < 1 || conc > 20) e.concurrency = 'Use um número de 1 a 20.'
  if (!d.configurationFolderName.trim()) e.configurationFolderName = 'Obrigatório.'
  if (!d.cronSchedule.trim()) e.cronSchedule = 'Obrigatório.'
  d.manualRotate.forEach((m, i) => {
    if (!DRIVE_ID.test(m.id)) e[`manual.${i}.id`] = 'ID inválido.'
    if (!m.name.trim()) e[`manual.${i}.name`] = 'Dê um nome.'
  })
  return e
}

function ConfigForm({ saved, status, onSaved }: { saved: RotatorConfig; status?: RotatorStatus; onSaved: (c: RotatorConfig) => void }) {
  const toast = useToast()
  const initial = toDraft(saved)
  const [d, setD] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(d) !== JSON.stringify(initial)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs = validate(d)
    flushSync(() => setErrors(errs)) // desenha os erros antes de mover o foco
    setFormError(null)
    if (Object.keys(errs).length) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    // só manda o que mudou
    const next: Partial<RotatorConfig> = {
      schedulerEnabled: d.schedulerEnabled,
      cronSchedule: d.cronSchedule.trim(),
      rotatePeriodDays: Number(d.rotatePeriodDays),
      clientsFolderId: d.clientsFolderId.trim() || null,
      configurationFolderName: d.configurationFolderName.trim(),
      manualRotate: d.manualRotate.map((m) => ({ id: m.id.trim(), name: m.name.trim() })),
      concurrency: Number(d.concurrency),
    }
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved[k as keyof RotatorConfig])))
    if (patch.clientsFolderId === null) delete patch.clientsFolderId // a API não aceita apagar o ID
    setPending(true)
    try {
      onSaved(await api<RotatorConfig>('/v1/rotator/config', { method: 'PATCH', json: patch }))
      toast('Configuração salva.')
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields)
      setFormError(errorText(err))
    } finally {
      setPending(false)
    }
  }

  const err = (k: string) => errors[k]
  const workersCron = [...new Set(status?.workers.map((w) => w.cronSchedule) ?? [])]

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {formError && <Alert tone="danger"><span role="alert">{formError}</span></Alert>}

      <Card title="Agendamento">
        <div className="flex flex-col gap-4">
          <Checkbox checked={d.schedulerEnabled} onChange={(e) => set('schedulerEnabled', e.target.checked)} label="Executar automaticamente" hint="Desligado, só roda pelo botão “Executar agora”." />
          <Field
            label="Horário (cron)"
            error={err('cronSchedule')}
            hint={<>Formato cron, no fuso do worker. Ex.: <code className="font-mono">30 7 * * *</code> = todo dia às 07:30. {workersCron.length > 0 && <>Workers agora: <code className="font-mono">{workersCron.map((c) => c ?? 'desligado').join(', ')}</code>.</>}</>}
          >
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={d.cronSchedule} onChange={(e) => set('cronSchedule', e.target.value)} className="font-mono sm:max-w-xs" spellCheck={false} autoComplete="off" />}
          </Field>
        </div>
      </Card>

      <Card title="Retenção">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Período (dias)" error={err('rotatePeriodDays')} hint="Backups mais velhos que isso são apagados. O mais novo de cada pasta é sempre preservado.">
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} value={d.rotatePeriodDays} onChange={(e) => set('rotatePeriodDays', e.target.value)} />}
          </Field>
          <Field label="Requisições simultâneas ao Drive" error={err('concurrency')} hint="De 1 a 20.">
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} max={20} value={d.concurrency} onChange={(e) => set('concurrency', e.target.value)} />}
          </Field>
        </div>
      </Card>

      <Card title="Pastas">
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID da pasta de clientes" error={err('clientsFolderId')} hint="Cada subpasta é uma empresa. Sem este ID, nada roda.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={d.clientsFolderId} onChange={(e) => set('clientsFolderId', e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" />}
            </Field>
            <Field label="Nome da subpasta de cada empresa" error={err('configurationFolderName')} hint="Exato, diferencia maiúsculas.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={d.configurationFolderName} onChange={(e) => set('configurationFolderName', e.target.value)} spellCheck={false} autoComplete="off" />}
            </Field>
          </div>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-medium">Pastas manuais</legend>
            <p className="-mt-2 text-xs text-muted">Rotacionadas direto pelo ID, além das automáticas. O nome só aparece nos relatórios.</p>
            {err('manualRotate') && <p className="text-xs text-danger">{err('manualRotate')}</p>}
            {d.manualRotate.length === 0 && <p className="text-sm text-muted">Nenhuma pasta manual.</p>}
            {d.manualRotate.map((m, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <Field label={`Nome da pasta manual ${i + 1}`} error={err(`manual.${i}.name`)}>
                    {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={m.name} placeholder="Ex.: Helpdesk configs" onChange={(e) => set('manualRotate', d.manualRotate.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />}
                  </Field>
                  <Field label={`ID da pasta manual ${i + 1}`} error={err(`manual.${i}.id`)}>
                    {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={m.id} className="font-mono" spellCheck={false} autoComplete="off" onChange={(e) => set('manualRotate', d.manualRotate.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)))} />}
                  </Field>
                </div>
                <Button variant="ghost" aria-label={`Remover pasta manual ${m.name || i + 1}`} className="mt-7 px-2.5 text-danger" onClick={() => set('manualRotate', d.manualRotate.filter((_, j) => j !== i))}>
                  <IconTrash />
                </Button>
              </div>
            ))}
            <div>
              <Button onClick={() => set('manualRotate', [...d.manualRotate, { id: '', name: '' }])}><IconPlus /> Adicionar pasta</Button>
            </div>
          </fieldset>
        </div>
      </Card>

      <Alert tone="accent">
        Apagar de verdade ou só simular não é configurável aqui: depende de <code className="font-mono">ROTATOR_DRY_RUN</code> no ambiente de cada worker.
      </Alert>

      {/* barra de alterações pendentes */}
      {dirty && (
        <div className="sticky bottom-0 z-20 -mx-3 border-t border-line bg-surface/95 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Alterações não salvas</p>
            <div className="flex gap-2">
              <Button onClick={() => { setD(initial); setErrors({}); setFormError(null) }} disabled={pending}>Descartar</Button>
              <Button type="submit" variant="primary" pending={pending}>Salvar</Button>
            </div>
          </div>
        </div>
      )}
    </form>
  )
}
