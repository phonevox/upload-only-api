import { describe, it, expect } from 'vitest'
import { PRESETS, DEFAULT_APPEARANCE, TOKENS, contrast, deriveTokens, resolve, schemeFor, parseAppearance, nextMode, appearanceFor, cachePayload, type Scheme, type Tokens } from './theme'

const PAIRS: [keyof Tokens, keyof Tokens][] = [['ink', 'bg'], ['muted', 'bg'], ['link', 'bg'], ['accent-ink', 'accent'], ['hover-ink', 'hover'], ['warning-ink', 'bg'], ['danger', 'bg'], ['success', 'bg']]
const illegible = (t: Tokens) => PAIRS.filter(([a, b]) => contrast(t[a], t[b]) < 4.5).map(([a, b]) => `${a}/${b} ${contrast(t[a], t[b]).toFixed(2)}`)

describe('deriveTokens', () => {
  it('todo preset é legível nos dois esquemas', () => {
    for (const p of PRESETS) for (const s of ['dark', 'light'] as Scheme[]) expect(illegible(deriveTokens(p.base, s)), `${p.id}/${s}`).toEqual([])
  })
  it('gera todos os tokens como hex', () => {
    const t = deriveTokens(PRESETS[0].base, 'dark')
    for (const k of TOKENS) expect(t[k]).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('bg invertido e destaque escuro continuam legíveis', () => {
    const weird = { bgDark: '#ffffff', bgLight: '#000000', c30: '#1b1626', c10: '#20202a' }
    expect(illegible(deriveTokens(weird, 'dark'))).toEqual([])
    expect(illegible(deriveTokens(weird, 'light'))).toEqual([])
    expect(illegible(deriveTokens({ bgDark: '#121314', bgLight: '#ffffff', c30: '#ffff00', c10: '#c3f26b' }, 'light'))).toEqual([])
  })
  it('fundo, faixas e barra de abas são neutros: a cor 30 só aparece no hover', () => {
    const a = deriveTokens({ ...PRESETS[0].base, c30: '#ff00ff' }, 'dark')
    const b = deriveTokens({ ...PRESETS[0].base, c30: '#00ffff' }, 'dark')
    for (const k of ['bg', 'surface', 'surface-2', 'nav', 'line', 'muted'] as const) expect(a[k], k).toBe(b[k])
  })
  it('accent e hover são exatamente as cores 10 e 30', () => {
    const t = deriveTokens(PRESETS[0].base, 'light')
    expect(t.accent).toBe('#1954b3')
    expect(t.hover).toBe('#ff70fa')
    expect(t.bg).toBe('#f3f1ec')
  })
})

// texto aparece sobre o fundo e sobre todas as superfícies (zebra, barra de abas, hover de linha)
const SURFACES = ['bg', 'surface', 'surface-2', 'nav', 'row-hover'] as const
const TEXTS = ['ink', 'muted', 'link', 'success', 'danger', 'warning-ink'] as const
const illegibleOnSurfaces = (t: Tokens) =>
  TEXTS.flatMap((a) => SURFACES.filter((b) => contrast(t[a], t[b]) < 4.5).map((b) => `${a}/${b} ${contrast(t[a], t[b]).toFixed(2)}`))

describe('contraste sobre as superfícies', () => {
  it('presets nos dois esquemas', () => {
    for (const p of PRESETS) for (const s of ['dark', 'light'] as Scheme[]) expect(illegibleOnSurfaces(deriveTokens(p.base, s)), `${p.id}/${s}`).toEqual([])
  })
  it('fundos extremos: invertido e cinza médio', () => {
    for (const bg of ['#ffffff', '#000000', '#777777', '#808080'])
      for (const s of ['dark', 'light'] as Scheme[])
        expect(illegibleOnSurfaces(deriveTokens({ bgDark: bg, bgLight: bg, c30: '#b7a4ff', c10: '#ff9e5e' }, s)), `${bg}/${s}`).toEqual([])
  })
})

describe('resolve / schemeFor / nextMode', () => {
  it('system segue o SO; modo travado ignora', () => {
    expect(schemeFor('system', 'light')).toBe('light')
    expect(schemeFor('dark', 'light')).toBe('dark')
    expect(schemeFor('light', 'dark')).toBe('light')
  })
  it('advanced do esquema ativo vence o derivado', () => {
    const r = resolve({ ...DEFAULT_APPEARANCE, advanced: { dark: { surface: '#ff0000' }, light: { surface: '#00ff00' } } }, 'dark')
    expect(r.scheme).toBe('dark')
    expect(r.tokens.surface).toBe('#ff0000')
  })
  it('cicla os modos', () => {
    expect(nextMode('system')).toBe('dark')
    expect(nextMode('dark')).toBe('light')
    expect(nextMode('light')).toBe('system')
  })
})

describe('parseAppearance', () => {
  it('lixo vira o padrão', () => {
    for (const x of [null, 'x', { v: 2 }, { ...DEFAULT_APPEARANCE, base: { bgDark: 'red' } }]) expect(parseAppearance(x)).toEqual(DEFAULT_APPEARANCE)
  })
  it('descarta token desconhecido do avançado e mantém o resto', () => {
    const a = parseAppearance({ ...DEFAULT_APPEARANCE, advanced: { dark: { glow: '#ffffff', surface: '#111111' } } })
    expect(a.advanced?.dark).toEqual({ surface: '#111111' })
  })
})

describe('appearanceFor / cachePayload', () => {
  it('usuário sem preferência recebe o padrão (não herda o anterior)', () => {
    expect(appearanceFor({ appearance: null })).toEqual(DEFAULT_APPEARANCE)
    expect(appearanceFor(null)).toEqual(DEFAULT_APPEARANCE)
  })
  it('cache leva os dois esquemas prontos', () => {
    const c = cachePayload(DEFAULT_APPEARANCE)
    expect(c.mode).toBe('system')
    expect(c.dark.bg).toBe('#121314')
    expect(c.light.bg).toBe('#f3f1ec')
    expect(c.font).toContain('JetBrains Mono')
  })
})

describe('leonardo só conhece o modo escuro', () => {
  const leo = { ...DEFAULT_APPEARANCE, preset: 'leonardo', base: PRESETS.find((p) => p.id === 'leonardo')!.base }
  it('claro, sistema claro ou escuro: sempre escuro', () => {
    for (const mode of ['light', 'system', 'dark'] as const) expect(resolve({ ...leo, mode }, 'light').scheme, mode).toBe('dark')
  })
  it('o cache já sai escuro (não pisca claro ao abrir)', () => {
    expect(cachePayload({ ...leo, mode: 'light' }).mode).toBe('dark')
  })
  it('os outros presets seguem o modo normalmente', () => {
    expect(resolve({ ...DEFAULT_APPEARANCE, mode: 'light' }, 'dark').scheme).toBe('light')
  })
})
