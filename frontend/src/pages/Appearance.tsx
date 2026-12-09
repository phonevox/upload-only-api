import { useEffect, useState, type ReactNode } from 'react'
import { errorText } from '../api'
import { useAppearance } from '../appearance'
import { contrast, deriveTokens, FONTS, PRESETS, TOKENS, type Appearance, type Base, type FontId, type Mode, type Scheme, type Token, type Tokens } from '../theme'
import { Button, ConfirmDialog, cx, PageHeader, Select, useToast } from '../ui/ui'

const MODES: { id: Mode; label: string }[] = [
  { id: 'system', label: 'sistema' },
  { id: 'dark', label: 'escuro' },
  { id: 'light', label: 'claro' },
]

const BASE_FIELDS: { key: keyof Base; label: string; hint: string }[] = [
  { key: 'bgDark', label: 'fundo escuro', hint: 'a base do painel no tema escuro; as faixas das tabelas saem dela' },
  { key: 'bgLight', label: 'fundo claro', hint: 'a base do painel no tema claro; as faixas das tabelas saem dela' },
  { key: 'c30', label: 'cor secundária', hint: 'o bloco que aparece quando você passa o mouse em abas, botões e linhas' },
  { key: 'c10', label: 'cor de destaque', hint: 'a aba ativa, o botão principal e os links' },
]

// pares texto/fundo checados no avançado (mesma lista dos testes de contraste)
const PAIRS: [Token, Token][] = [['ink', 'bg'], ['muted', 'bg'], ['link', 'bg'], ['accent-ink', 'accent'], ['hover-ink', 'hover'], ['warning-ink', 'bg'], ['danger', 'bg'], ['success', 'bg']]

const HEX = /^#[0-9a-fA-F]{6}$/

/** Abas chapadas: ativa em bloco de destaque (hover só sublinha); as outras ganham o bloco de hover. */
function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 bg-nav p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cx('px-3 py-1.5 hover:underline', value === o.id ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-hover hover:text-hover-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Seletor de cor + campo hex (aceita só #rrggbb; aplica ao sair do campo ou com Enter). */
function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const commit = () => (HEX.test(text) ? onChange(text.toLowerCase()) : setText(value))
  return (
    <span className="flex items-center gap-2">
      <input type="color" aria-label={`${label} (seletor)`} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer border-0 bg-transparent p-0" />
      <input
        aria-label={`${label} (hex)`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        spellCheck={false}
        className={cx('h-8 w-24 border-b-2 bg-surface px-2 font-mono text-sm focus:outline-none', HEX.test(text) ? 'border-line focus:border-accent' : 'border-danger')}
      />
    </span>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-2 text-sm font-bold"><span className="text-link">##</span> {title}</h2>
    {children}
  </section>
)

const Swatch = ({ color }: { color: string }) => <span aria-hidden="true" className="inline-block size-4" style={{ background: color }} />

export function AppearancePage() {
  // o rascunho mora no provider (active): o botão de modo do cabeçalho e esta tela editam o mesmo
  const { saved, active: draft, setDraft, save, reset } = useAppearance()
  const toast = useToast()
  const setLocal = (next: Appearance | ((d: Appearance) => Appearance)) => setDraft(typeof next === 'function' ? next(draft) : next)
  const [advScheme, setAdvScheme] = useState<Scheme>('dark')
  const [pending, setPending] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  // o rascunho já aparece ao vivo no painel todo; sair da tela descarta
  useEffect(() => () => setDraft(null), [setDraft])

  const update = (patch: Partial<Appearance>) => setLocal((d) => ({ ...d, ...patch }))
  const setBase = (key: keyof Base, hex: string) => setLocal((d) => ({ ...d, preset: 'custom', base: { ...d.base, [key]: hex } }))
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  const derived: Tokens = deriveTokens(draft.base, advScheme)
  const overrides = draft.advanced?.[advScheme] ?? {}
  const effective: Tokens = { ...derived, ...overrides }
  const setOverride = (t: Token, hex: string | null) =>
    setLocal((d) => {
      const cur = { ...(d.advanced?.[advScheme] ?? {}) }
      if (hex === null) delete cur[t]
      else cur[t] = hex
      return { ...d, advanced: { ...d.advanced, [advScheme]: cur } }
    })
  const warnings = (t: Token) =>
    PAIRS.filter(([a, b]) => (a === t || b === t) && (overrides[a] || overrides[b]))
      .map(([a, b]) => ({ pair: `${a}/${b}`, ratio: contrast(effective[a], effective[b]) }))
      .filter((w) => w.ratio < 4.5)

  async function submit() {
    setPending(true)
    try {
      await save(draft)
      toast('Aparência salva.')
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setPending(false)
    }
  }

  async function doReset() {
    setPending(true)
    try {
      await reset()
      setConfirmReset(false)
      toast('Tema padrão restaurado.')
    } catch (err) {
      toast(errorText(err), 'danger')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PageHeader title="aparência" description="Suas cores no painel, salvas na sua conta." />

      <div className="flex flex-col gap-8">
      <Section title="modo">
        <Tabs label="Modo do tema" value={draft.mode} options={MODES} onChange={(mode) => update({ mode })} />
      </Section>

      <Section title="presets">
        <ul className="[&>li:nth-child(even)]:bg-surface-2 [&>li:nth-child(odd)]:bg-surface">
          {PRESETS.map((p) => {
            const on = draft.preset === p.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ preset: p.id, base: p.base, advanced: undefined })}
                  className={cx('flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:underline', on ? 'bg-accent text-accent-ink' : 'hover:bg-hover hover:text-hover-ink')}
                >
                  <span className="flex">{[p.base.bgDark, p.base.bgLight, p.base.c30, p.base.c10].map((c, i) => <Swatch key={i} color={c} />)}</span>
                  {p.name}
                  {p.id === PRESETS[0].id && <span className="text-xs opacity-80">(padrão)</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="cores (60-30-10)">
        <div className="overflow-x-auto">
          <table className="zebra">
            <tbody>
              {BASE_FIELDS.map((f) => (
                <tr key={f.key}>
                  <td className="w-44 whitespace-nowrap">{f.label}</td>
                  <td className="w-44"><ColorInput label={f.label} value={draft.base[f.key]} onChange={(hex) => setBase(f.key, hex)} /></td>
                  <td className="text-muted">{f.hint}</td>
                </tr>
              ))}
              <tr>
                <td>fonte</td>
                <td colSpan={2}>
                  <Select aria-label="Fonte" value={draft.font} onChange={(e) => update({ font: e.target.value as FontId })} className="max-w-56">
                    {(Object.keys(FONTS) as FontId[]).map((id) => <option key={id} value={id}>{FONTS[id].name}</option>)}
                  </Select>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="avançado">
        <details>
          <summary className="cursor-pointer text-link hover:underline">mexer em cada cor (separado por tema)</summary>
          <div className="mt-3 flex flex-col gap-3">
            <Tabs label="Tema do avançado" value={advScheme} options={[{ id: 'dark', label: 'escuro' }, { id: 'light', label: 'claro' }]} onChange={setAdvScheme} />
            <div className="overflow-x-auto">
              <table className="zebra">
                <thead><tr><th>cor</th><th>valor</th><th><span className="sr-only">ações e avisos</span></th></tr></thead>
                <tbody>
                  {TOKENS.map((t) => (
                    <tr key={t}>
                      <td className="w-40 font-mono whitespace-nowrap">{t}</td>
                      <td className="w-44"><ColorInput label={t} value={effective[t]} onChange={(hex) => setOverride(t, hex)} /></td>
                      <td className="whitespace-nowrap">
                        {overrides[t] && <Button variant="secondary" onClick={() => setOverride(t, null)} aria-label={`Resetar ${t}`}>resetar</Button>}
                        {warnings(t).map((w) => <span key={w.pair} className="ml-2 text-warning-ink">! contraste {w.pair} {w.ratio.toFixed(1)}:1</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </Section>

      </div>

      <div className="sticky bottom-0 z-20 -mx-4 mt-8 flex flex-wrap items-center justify-between gap-2 bg-nav px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0">
        <Button variant="secondary" onClick={() => setConfirmReset(true)} disabled={pending}>restaurar padrão</Button>
        <div className="flex items-center gap-1">
          {dirty && <span className="mr-2 text-sm text-muted">alterações não salvas</span>}
          <Button variant="secondary" onClick={() => setDraft(null)} disabled={!dirty || pending}>descartar</Button>
          <Button variant="primary" onClick={() => void submit()} pending={pending} disabled={!dirty}>[salvar]</Button>
        </div>
      </div>

      <ConfirmDialog open={confirmReset} title="Voltar ao tema padrão?" confirmLabel="Restaurar" pending={pending} onCancel={() => setConfirmReset(false)} onConfirm={() => void doReset()}>
        Suas cores salvas são apagadas e o painel volta ao preset lima + violeta, seguindo o tema do sistema.
      </ConfirmDialog>
    </>
  )
}
