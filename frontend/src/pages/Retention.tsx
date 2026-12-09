import { useAuth } from '../auth'
import { can } from '../permissions'
import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { api, ApiError, errorText, type RotatorConfig, type RotatorStatus } from '../api'
import { useResource } from '../useResource'
import { Alert, Button, Card, Checkbox, ErrorState, Field, Help, HoverTip, Input, PageHeader, PullToRefresh, RefreshButton, Skeleton, useToast } from '../ui/ui'
import { CronField } from './CronField'

const DRIVE_ID = /^[\w-]{10,}$/

export function RetentionPage() {
  const config = useResource<RotatorConfig>('/v1/rotator/config')
  const status = useResource<RotatorStatus>('/v1/rotator/status')
  const workers = status.data?.workers ?? []
  const realDelete = workers.filter((w) => !w.masterDryRun).length

  return (
    <PullToRefresh onRefresh={() => Promise.all([config.reload(), status.reload()])}>
      <PageHeader
        title="retenção dos backups das centrais"
        description="Quanto tempo os backups que as centrais mandam ficam no Drive. Só as pastas abaixo são tocadas; o resto do Drive fica de fora."
        actions={<RefreshButton onClick={() => void Promise.all([config.reload(), status.reload()])} pending={config.loading} />}
      />
      {/* aviso de ambiente primeiro: ele muda o que o resto da página faz */}
      {workers.length > 0 && realDelete < workers.length && (
        <div className="mb-8">
          <Alert tone="warning">
            {realDelete === 0 ? (
              <>Seus workers estão com <code className="font-mono">ROTATOR_DRY_RUN</code> ligado no ambiente, e isso impede o rotator de apagar qualquer arquivo: com essa config, ele só simula.</>
            ) : (
              <>Alguns workers estão com <code className="font-mono">ROTATOR_DRY_RUN</code> ligado no ambiente e só simulam; os outros apagam de verdade, então o resultado depende de quem pegar a execução.</>
            )}
          </Alert>
        </div>
      )}
      {config.loading ? <Skeleton rows={5} /> : config.error || !config.data ? (
        <ErrorState error={config.error} onRetry={() => void config.reload()} />
      ) : (
        // key: recarregar descarta o rascunho e recomeça do valor salvo
        <ConfigForm key={JSON.stringify(config.data)} saved={config.data} onSaved={(c) => config.setData(c)} />
      )}
    </PullToRefresh>
  )
}

type Draft = Omit<RotatorConfig, 'clientsFolderId' | 'rotatePeriodDays' | 'concurrency'> & {
  clientsFolderId: string
  rotatePeriodDays: string
  concurrency: string
}
const toDraft = (c: RotatorConfig): Draft => ({ ...c, clientsFolderId: c.clientsFolderId ?? '', rotatePeriodDays: String(c.rotatePeriodDays), keepLastFile: c.keepLastFile ?? true, concurrency: String(c.concurrency) })

/** Validação local (o backend valida de novo; os erros dele também aparecem por campo). */
function validate(d: Draft) {
  const e: Record<string, string> = {}
  if (d.clientsFolderId && !DRIVE_ID.test(d.clientsFolderId)) e.clientsFolderId = 'Esse não parece um ID de pasta do Drive; copie da URL da pasta, depois de /folders/.'
  const days = Number(d.rotatePeriodDays)
  if (!Number.isInteger(days) || days < 1) e.rotatePeriodDays = 'Precisa ser um número inteiro de dias, de 1 para cima.'
  const conc = Number(d.concurrency)
  if (!Number.isInteger(conc) || conc < 1 || conc > 20) e.concurrency = 'Escolha um número entre 1 e 20.'
  if (!d.configurationFolderName.trim()) e.configurationFolderName = 'Sem esse nome o rotator não sabe qual subpasta limpar.'
  if (!d.cronSchedule.trim()) e.cronSchedule = 'Escolha um horário.'
  d.manualRotate.forEach((m, i) => {
    if (!DRIVE_ID.test(m.id)) e[`manual.${i}.id`] = 'Esse não parece um ID de pasta do Drive.'
    if (!m.name.trim()) e[`manual.${i}.name`] = 'Dê um nome para reconhecer a pasta nos relatórios.'
  })
  return e
}

function ConfigForm({ saved, onSaved }: { saved: RotatorConfig; onSaved: (c: RotatorConfig) => void }) {
  const canConfigure = can(useAuth().user, 'panel.configure')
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
      keepLastFile: d.keepLastFile,
      clientsFolderId: d.clientsFolderId.trim() || null,
      configurationFolderName: d.configurationFolderName.trim(),
      manualRotate: d.manualRotate.map((m) => ({ id: m.id.trim(), name: m.name.trim() })),
      concurrency: Number(d.concurrency),
    }
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved[k as keyof RotatorConfig])))
    setPending(true)
    try {
      onSaved(await api<RotatorConfig>('/v1/rotator/config', { method: 'PATCH', json: patch }))
      toast('Configuração salva; os workers pegam em alguns segundos.')
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields)
      setFormError(errorText(err))
    } finally {
      setPending(false)
    }
  }

  const err = (k: string) => errors[k]
  const noTargets = !d.clientsFolderId.trim() && d.manualRotate.every((m) => !m.id.trim())

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8">
      {!canConfigure && <Alert tone="accent">Você pode ver a retenção, mas não tem permissão para mudar.</Alert>}
      <fieldset disabled={!canConfigure} className="contents">
      {formError && <Alert tone="danger"><span role="alert">{formError}</span></Alert>}

      {/* 1. onde: delimita tudo o que vem depois (só essas pastas são tocadas) */}
      <Card title="Onde ficam os backups">
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pasta de clientes (ID no Drive)" error={err('clientsFolderId')} help="Cada subpasta dela é uma empresa.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={d.clientsFolderId} onChange={(e) => set('clientsFolderId', e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" />}
            </Field>
            <Field label="Pasta de backup dentro de cada empresa" error={err('configurationFolderName')} help="O nome exato, com as mesmas maiúsculas e minúsculas do Drive.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} value={d.configurationFolderName} onChange={(e) => set('configurationFolderName', e.target.value)} spellCheck={false} autoComplete="off" />}
            </Field>
          </div>

          {/* mesma forma dos outros campos: rótulo com [?], cabeçalho das colunas uma vez só, ações como texto */}
          <fieldset className="flex min-w-0 flex-col gap-1.5">
            <legend className="mb-1.5 flex items-center gap-1.5 text-sm text-muted">
              Outras pastas de backup <Help text="Para backups que não estão dentro da pasta de clientes. O nome serve só para reconhecer a pasta nos relatórios." />
            </legend>
            {err('manualRotate') && <p className="text-xs text-danger">{err('manualRotate')}</p>}
            {d.manualRotate.length > 0 && (
              <div aria-hidden="true" className="hidden grid-cols-[1fr_1fr_4.5rem] gap-2 text-xs text-muted sm:grid">
                <span>nome</span><span>ID no Drive</span>
              </div>
            )}
            {d.manualRotate.map((m, i) => (
              <div key={i} className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_4.5rem]">
                <div>
                  <Input aria-label={`Nome da pasta ${i + 1}`} aria-invalid={!!err(`manual.${i}.name`)} value={m.name} placeholder="ex.: helpdesk configs" onChange={(e) => set('manualRotate', d.manualRotate.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  {err(`manual.${i}.name`) && <p className="mt-1 text-xs text-danger">{err(`manual.${i}.name`)}</p>}
                </div>
                <div>
                  <Input aria-label={`ID da pasta ${i + 1}`} aria-invalid={!!err(`manual.${i}.id`)} value={m.id} placeholder="ex.: 1AbCdEfGhIjK" className="font-mono" spellCheck={false} autoComplete="off" onChange={(e) => set('manualRotate', d.manualRotate.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)))} />
                  {err(`manual.${i}.id`) && <p className="mt-1 text-xs text-danger">{err(`manual.${i}.id`)}</p>}
                </div>
                <Button variant="ghost" aria-label={`Remover pasta ${m.name || i + 1}`} className="justify-self-start text-danger" onClick={() => set('manualRotate', d.manualRotate.filter((_, j) => j !== i))}>
                  remover
                </Button>
              </div>
            ))}
            <div>
              <Button variant="ghost" className="-ml-2" onClick={() => set('manualRotate', [...d.manualRotate, { id: '', name: '' }])}>+ adicionar pasta</Button>
            </div>
          </fieldset>
        </div>
      </Card>

      {/* sem nenhuma pasta não há o que rotacionar: o resto fica travado (os valores salvos continuam) */}
      <HoverTip text={noTargets ? 'Nada para rotacionar ainda. Configure a pasta de clientes ou adicione as pastas que devem ser rotacionadas.' : undefined}>
      {noTargets && <p className="sr-only">Configure a pasta de clientes ou adicione as pastas que devem ser rotacionadas para liberar o resto.</p>}
      <fieldset disabled={noTargets} className="flex min-w-0 flex-col gap-8 disabled:pointer-events-none disabled:opacity-50">
      {/* 2. quanto tempo */}
      <Card title="Retenção">
        <div className="flex flex-col gap-4">
          <Field label="Dias" error={err('rotatePeriodDays')} help="Backups mais velhos que isso são apagados na rotação.">
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} value={d.rotatePeriodDays} onChange={(e) => set('rotatePeriodDays', e.target.value)} className="sm:max-w-32" />}
          </Field>
          <Checkbox
            checked={d.keepLastFile}
            onChange={(e) => set('keepLastFile', e.target.checked)}
            label="Sempre manter o backup mais recente de cada pasta"
            help="Marcado, o mais recente fica mesmo que todos já tenham passado do prazo. Desmarcado, uma pasta em que tudo passou do prazo fica vazia."
          />
        </div>
      </Card>

      {/* 3. quando */}
      <Card title="Quando rotacionar">
        <div className="flex flex-col gap-4">
          <Checkbox
            checked={d.schedulerEnabled}
            onChange={(e) => set('schedulerEnabled', e.target.checked)}
            label="Rotacionar automaticamente"
            help="Ligado, roda sozinho no horário abaixo. Desligado, só roda pelo botão “Executar agora”, na aba rotator."
          />
          {/* desligada a rotação automática, o horário não vale: fica travado (o valor salvo continua) */}
          <fieldset disabled={!d.schedulerEnabled} className="min-w-0 disabled:opacity-50">
            <CronField value={d.cronSchedule} onChange={(v) => set('cronSchedule', v)} error={err('cronSchedule')} />
          </fieldset>
        </div>
      </Card>

      {/* 4. técnico */}
      <details className="group" open={!!err('concurrency')}>
        <summary className="cursor-pointer text-sm font-bold"><span className="text-link">##</span> avançado</summary>
        <div className="mt-3">
          <Field label="Pedidos ao Drive em paralelo" error={err('concurrency')} help="Entre 1 e 20. Mais deixa a rotação rápida, mas o Drive pode começar a recusar.">
            {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} max={20} value={d.concurrency} onChange={(e) => set('concurrency', e.target.value)} className="sm:max-w-32" />}
          </Field>
        </div>
      </details>

      </fieldset>
      </HoverTip>

      {/* barra de alterações pendentes */}
      {dirty && (
        <div className="sticky bottom-0 z-20 -mx-4 bg-nav px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Você tem alterações não salvas.</p>
            <div className="flex gap-2">
              <Button onClick={() => { setD(initial); setErrors({}); setFormError(null) }} disabled={pending}>Descartar</Button>
              <Button type="submit" variant="primary" pending={pending}>Salvar</Button>
            </div>
          </div>
        </div>
      )}
      </fieldset>
    </form>
  )
}
