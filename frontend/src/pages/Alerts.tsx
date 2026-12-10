import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, errorText, type AlertConfig } from '../api'
import { useAuth } from '../auth'
import { can } from '../permissions'
import { useResource } from '../useResource'
import { Alert, Button, Card, Checkbox, ErrorState, Field, Input, PageHeader, Skeleton, UnsavedBar, useToast } from '../ui/ui'

type Draft = { discordEnabled: boolean; webhookUrl: string; staleHours: string; ipWindowDays: string; sendTime: string }
const toDraft = (c: AlertConfig): Draft => ({ discordEnabled: c.discordEnabled, webhookUrl: '', staleHours: String(c.staleHours), ipWindowDays: String(c.ipWindowDays), sendTime: c.sendTime })

/** Alertas das centrais: os limites valem para o painel; o Discord recebe um resumo por dia, se ligado. */
export function AlertsPage() {
  const config = useResource<AlertConfig>('/v1/alerts/config')
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="alertas" description="Avisam quando uma central fica sem mandar backup ou manda de mais de um IP." />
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

  const dirty = d.discordEnabled !== saved.discordEnabled || d.webhookUrl.trim() !== '' || d.staleHours !== String(saved.staleHours)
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
    const patch: Record<string, unknown> = { discordEnabled: d.discordEnabled && hasWebhook, staleHours: hours, ipWindowDays: days, sendTime: d.sendTime }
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
        {/* bento: o que é alerta e como ele sai ficam lado a lado; o discord é só a integração, embaixo */}
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-x-16">
        <Card title="Quando alertar">
          <div className="flex flex-col gap-4">
            <Field label="Sem backup há mais de (horas)" error={errors.staleHours} help="Central ativa que não manda backup há mais que isso. Central que nunca mandou conta a partir da criação.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} max={720} value={d.staleHours} onChange={(e) => set('staleHours', e.target.value)} className="sm:max-w-32" />}
            </Field>
            <Field label="IPs diferentes nos últimos (dias)" error={errors.ipWindowDays} help="Central que mandou de dois ou mais IPs nesse período. Pode ser o mesmo token em duas centrais, ou só uma troca de IP do provedor.">
              {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="number" inputMode="numeric" min={1} max={90} value={d.ipWindowDays} onChange={(e) => set('ipWindowDays', e.target.value)} className="sm:max-w-32" />}
            </Field>
          </div>
        </Card>

        <Card title="Envio">
          <div className="flex flex-col gap-4">
            {/* sem webhook (salvo ou digitado agora) não há para onde mandar: a opção fica travada */}
            <Checkbox
              checked={d.discordEnabled && hasWebhook}
              disabled={!hasWebhook}
              onChange={(e) => set('discordEnabled', e.target.checked)}
              label="Enviar alertas no Discord"
              tip={hasWebhook ? undefined : 'Configure o webhook do Discord abaixo primeiro.'}
              help="Um resumo por dia, no horário abaixo, só quando há algum alerta."
            />
            <fieldset disabled={!d.discordEnabled || !hasWebhook} className="min-w-0 disabled:opacity-50">
              <Field label="Horário do resumo" error={errors.sendTime}>
                {(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} type="time" value={d.sendTime} onChange={(e) => set('sendTime', e.target.value)} className="sm:max-w-32" />}
              </Field>
            </fieldset>
          </div>
        </Card>
        </div>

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
