import { useEffect, useId, useState, type FormEvent } from 'react'
import { api, ApiError, errorText, type AlertConfig } from '../api'
import { useAuth } from '../auth'
import { can } from '../permissions'
import { useResource } from '../useResource'
import { Alert, Button, Card, Checkbox, ErrorState, Field, Help, HoverTip, Input, PageHeader, Skeleton, UnsavedBar, useToast } from '../ui/ui'

type Draft = { staleEnabled: boolean; multiIpEnabled: boolean; discordEnabled: boolean; webhookUrl: string; staleHours: string; ipWindowDays: string; sendTime: string }
const toDraft = (c: AlertConfig): Draft => ({ staleEnabled: c.staleEnabled, multiIpEnabled: c.multiIpEnabled, discordEnabled: c.discordEnabled, webhookUrl: '', staleHours: String(c.staleHours), ipWindowDays: String(c.ipWindowDays), sendTime: c.sendTime })

/** Alertas das centrais: os limites valem para o painel; o Discord recebe um resumo por dia, se ligado. */
export function AlertsPage() {
  const config = useResource<AlertConfig>('/v1/alerts/config')
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="alertas" description="Aparecem no painel. Com um webhook, também no Discord." />
      {config.error ? <ErrorState error={config.error} onRetry={() => void config.reload()} /> : !config.data ? <Skeleton /> : (
        <AlertsForm saved={config.data} onSaved={(c) => config.setData(c)} />
      )}
    </div>
  )
}

function AlertsForm({ saved, onSaved }: { saved: AlertConfig; onSaved: (c: AlertConfig) => void }) {
  const canConfigure = can(useAuth().user, 'panel.configure')
  const toast = useToast()
  const [d, setD] = useState<Draft>(() => toDraft(saved))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [testing, setTesting] = useState(false)
  useEffect(() => setD(toDraft(saved)), [saved])
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const hasWebhook = saved.webhookSet || d.webhookUrl.trim() !== ''

  const dirty = d.staleEnabled !== saved.staleEnabled || d.multiIpEnabled !== saved.multiIpEnabled || d.discordEnabled !== saved.discordEnabled || d.webhookUrl.trim() !== '' || d.staleHours !== String(saved.staleHours)
    || d.ipWindowDays !== String(saved.ipWindowDays) || d.sendTime !== saved.sendTime

  async function save(patch: Record<string, unknown>, done: string) {
    setPending(true)
    setErrors({})
    try {
      onSaved(await api<AlertConfig>('/v1/alerts/config', { method: 'PATCH', json: patch }))
      toast(done)
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields)
      toast(errorText(err), 'danger')
    } finally {
      setPending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const hours = Number(d.staleHours), days = Number(d.ipWindowDays)
    if (!Number.isInteger(hours) || hours < 1 || hours > 720) errs.staleHours = 'Entre 1 e 720 horas.'
    if (!Number.isInteger(days) || days < 1 || days > 90) errs.ipWindowDays = 'Entre 1 e 90 dias.'
    if (d.discordEnabled && !saved.webhookSet && !d.webhookUrl.trim()) errs.webhookUrl = 'Para mandar no Discord, informe o webhook.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const patch: Record<string, unknown> = { staleEnabled: d.staleEnabled, multiIpEnabled: d.multiIpEnabled, discordEnabled: d.discordEnabled && hasWebhook, staleHours: hours, ipWindowDays: days, sendTime: d.sendTime }
    if (d.webhookUrl.trim()) patch.webhookUrl = d.webhookUrl.trim()
    void save(patch, 'Configurações salvas.')
  }

  // ping: só uma mensagem de teste; test: o resumo de verdade, com os alertas de agora
  async function test(kind: 'ping' | 'test') {
    setTesting(true)
    try {
      await api(`/v1/alerts/${kind}`, { method: 'POST' })
      toast(kind === 'ping' ? 'Mensagem de teste enviada ao Discord.' : 'Resumo enviado ao Discord.')
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setTesting(false)
    }
  }

  return (
    <form id="alerts-form" onSubmit={submit} noValidate className="flex flex-col gap-12">
      {!canConfigure && <Alert tone="accent">Você pode ver os alertas, mas não tem permissão para mudar.</Alert>}
      <fieldset disabled={!canConfigure} className="contents">
        <Card title="Quando alertar">
          {/* cada alerta numa frase: liga/desliga, e o número dentro dela; desligado, o número trava */}
          <div className="flex flex-col gap-3">
            <AlertRule
              enabled={d.staleEnabled} onToggle={(v) => set('staleEnabled', v)}
              before="Sem backup há mais de" after="horas" value={d.staleHours} onValue={(v) => set('staleHours', v)} min={1} max={720}
              error={errors.staleHours} help="Conta de serviço (Central) que demorou mais que o tempo configurado desde o último backup; desconsidera contas que nunca enviaram nada."
            />
            <AlertRule
              enabled={d.multiIpEnabled} onToggle={(v) => set('multiIpEnabled', v)}
              before="Mais de um IP nos últimos" after="dias" value={d.ipWindowDays} onValue={(v) => set('ipWindowDays', v)} min={1} max={90}
              error={errors.ipWindowDays} help="Central que mandou de dois ou mais IPs nesse período. Pode ser o mesmo token em duas centrais, ou só uma troca de IP do provedor."
            />
          </div>
        </Card>

        {/* opcional: tudo o que é Discord fica aqui, do webhook ao resumo diário */}
        <Card title="Discord">
          <div className="flex flex-col gap-4">
            <Field label="Webhook" error={errors.webhookUrl} help="Em Configurações do canal → Integrações → Webhooks, no Discord. O endereço fica só no servidor: o painel nunca mostra de volta.">
              {(f) => (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="password" autoComplete="off" spellCheck={false} value={d.webhookUrl} onChange={(e) => set('webhookUrl', e.target.value)} placeholder={saved.webhookSet ? 'configurado; cole outro para trocar' : 'https://discord.com/api/webhooks/…'} className="font-mono" />
                  {saved.webhookSet && <Button onClick={() => void save({ webhookUrl: null, discordEnabled: false }, 'Webhook removido.')} disabled={pending}>remover</Button>}
                </div>
              )}
            </Field>
            {/* sem webhook (salvo ou digitado agora) não há para onde mandar: a opção fica travada */}
            {/* balão do painel (não o nativo do navegador), seguindo o mouse */}
            <HoverTip text={hasWebhook ? undefined : 'Configure o webhook acima primeiro.'}>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Checkbox checked={d.discordEnabled && hasWebhook} disabled={!hasWebhook} onChange={(e) => set('discordEnabled', e.target.checked)} label="Enviar resumo diário às" aria-description={hasWebhook ? undefined : 'Configure o webhook acima primeiro.'} />
                <span className="w-32 shrink-0">
                  <Input aria-label="Horário do resumo diário" aria-invalid={!!errors.sendTime} type="time" value={d.sendTime} onChange={(e) => set('sendTime', e.target.value)} disabled={!d.discordEnabled || !hasWebhook} className="disabled:opacity-50" />
                </span>
                <Help text="Um resumo por dia, nesse horário, só quando há algum alerta." />
              </div>
              {errors.sendTime && <p className="mt-1 text-sm text-danger">{errors.sendTime}</p>}
            </div>
            </HoverTip>
            <div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void test('ping')} pending={testing} disabled={!saved.webhookSet || dirty}>Enviar teste</Button>
                <Button onClick={() => void test('test')} pending={testing} disabled={!saved.webhookSet || dirty}>Enviar resumo agora</Button>
              </div>
              {saved.webhookSet && dirty && <p className="mt-1 text-xs text-muted">Salve antes de testar.</p>}
            </div>
          </div>
        </Card>

        <UnsavedBar dirty={dirty} pending={pending} form="alerts-form" onDiscard={() => { setD(toDraft(saved)); setErrors({}) }} />
      </fieldset>
    </form>
  )
}

/** Um alerta como frase: [x] Sem backup há mais de [48] horas [?] */
function AlertRule({ enabled, onToggle, before, after, value, onValue, min, max, error, help }: {
  enabled: boolean; onToggle: (v: boolean) => void; before: string; after: string
  value: string; onValue: (v: string) => void; min: number; max: number; error?: string; help: string
}) {
  const id = useId()
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Checkbox checked={enabled} onChange={(e) => onToggle(e.target.checked)} label={before} aria-describedby={error ? `${id}-err` : undefined} />
        {/* o Input base é w-full: a caixa de largura fixa segura o campo dentro da frase */}
        <span className="w-20 shrink-0">
          <Input aria-label={`${before} (${after})`} aria-invalid={!!error} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onValue(e.target.value)} disabled={!enabled} className="disabled:opacity-50" />
        </span>
        <span className={enabled ? undefined : 'opacity-50'}>{after}</span>
        <Help text={help} />
      </div>
      {error && <p id={`${id}-err`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  )
}
