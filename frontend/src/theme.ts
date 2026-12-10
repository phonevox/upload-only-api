// Tema do painel: 4 cores base (60-30-10) viram todos os tokens, sempre com contraste legível.
// Puro (sem DOM): quem aplica no documento é o appearance.tsx e o script inline do index.html.

export type Mode = 'system' | 'dark' | 'light'
export type Scheme = 'dark' | 'light'
export type FontId = 'jetbrains-mono' | 'ibm-plex-mono' | 'space-mono'

export const TOKENS = ['bg', 'surface', 'surface-2', 'row-hover', 'nav', 'line', 'ink', 'muted', 'accent', 'accent-ink', 'hover', 'hover-ink', 'link', 'danger', 'success', 'warning', 'warning-ink'] as const
export type Token = (typeof TOKENS)[number]
export type Tokens = Record<Token, string>

export interface Base { bgDark: string; bgLight: string; c30: string; c10: string }
export interface Appearance {
  v: 1
  mode: Mode
  preset: string
  base: Base
  font: FontId
  advanced?: Partial<Record<Scheme, Partial<Tokens>>>
}

const BG = { bgDark: '#121314', bgLight: '#f3f1ec' }
// fundo tingido só nos presets com tema natural; o resto usa o neutro (BG)
// o id fica igual para sempre (é o que vai salvo na preferência de cada um); o nome pode mudar
export const PRESETS: { id: string; name: string; base: Base }[] = [
  { id: 'uoe', name: 'uoe', base: { ...BG, c30: '#ff70fa', c10: '#1954b3' } },
  { id: 'laranja-lilas', name: 'dacctal', base: { ...BG, c30: '#d9a8ff', c10: '#ff9e5e' } },
  { id: 'lima-violeta', name: 'terminal', base: { ...BG, c30: '#b7a4ff', c10: '#c3f26b' } },
  { id: 'ambar-ciano', name: 'fósforo', base: { ...BG, c30: '#6fe3d6', c10: '#ffbf3c' } },
  { id: 'ciano-rosa', name: 'algodão-doce', base: { ...BG, c30: '#f2a7c3', c10: '#8fd6dc' } },
  { id: 'por-do-sol', name: 'pôr do sol', base: { ...BG, c30: '#ff8f70', c10: '#ffd166' } },
  { id: 'oceano', name: 'oceano', base: { bgDark: '#0f1720', bgLight: '#edf3f7', c30: '#7fb8ff', c10: '#4fd1c5' } },
  { id: 'floresta', name: 'floresta', base: { bgDark: '#111a14', bgLight: '#eef3ec', c30: '#c5e3a5', c10: '#5fbf6a' } },
  { id: 'morango', name: 'morango', base: { ...BG, c30: '#ff8fab', c10: '#ff4d6d' } },
  { id: 'twilight', name: 'twilight', base: { bgDark: '#16142a', bgLight: '#f1eef8', c30: '#ff9e7a', c10: '#a78bfa' } },
  { id: 'dusk', name: 'dusk', base: { bgDark: '#1c1716', bgLight: '#f6efe8', c30: '#f4a261', c10: '#6d8bd8' } },
  { id: 'aurora', name: 'aurora', base: { ...BG, c30: '#9b7bff', c10: '#7af0c2' } },
  // preto profundo (quase vantablack) e vermelho para todo lado
  { id: 'leonardo', name: 'leonardo', base: { bgDark: '#030303', bgLight: '#f7eeee', c30: '#8b0000', c10: '#e0101e' } },
]

export const DEFAULT_APPEARANCE: Appearance = { v: 1, mode: 'system', preset: 'uoe', base: PRESETS[0].base, font: 'jetbrains-mono' }

export const FONTS: Record<FontId, { name: string; stack: string }> = {
  'jetbrains-mono': { name: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, monospace" },
  'ibm-plex-mono': { name: 'IBM Plex Mono', stack: "'IBM Plex Mono', ui-monospace, monospace" },
  'space-mono': { name: 'Space Mono', stack: "'Space Mono', ui-monospace, monospace" },
}

// ---------- cor ----------
const HEX = /^#[0-9a-fA-F]{6}$/
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')

function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Razão de contraste WCAG (1..21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** Mistura em sRGB: `t` é a fração de `b` (0 = a, 1 = b). */
export function mix(a: string, b: string, t: number): string {
  const [ca, cb] = [rgb(a), rgb(b)]
  return toHex(ca.map((v, i) => v + (cb[i] - v) * t))
}

const MIN = 4.5
const SOFT: [string, string] = ['#141414', '#f4f2ee']
const PURE: [string, string] = ['#000000', '#ffffff']
/** Menor contraste de `c` contra qualquer uma das superfícies. */
const worst = (c: string, on: string[]) => Math.min(...on.map((b) => contrast(c, b)))
const best = (on: string[], [x, y]: [string, string]) => (worst(x, on) >= worst(y, on) ? x : y)
/** Texto para usar sobre `on`: tons suaves quando bastam, preto/branco puro quando não. */
function onColor(...on: string[]): string {
  const soft = best(on, SOFT)
  return worst(soft, on) >= MIN ? soft : best(on, PURE)
}
/** Aproxima `c` de `ink` até contrastar com todas as superfícies. */
function legibleOn(c: string, on: string[], ink: string): string {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const m = mix(c, ink, Math.min(t, 1))
    if (worst(m, on) >= MIN) return m
  }
  return ink
}

const STATUS = {
  dark: { danger: '#ff7a6e', success: '#8fd98a', warning: '#f2d36b', 'warning-ink': '#f2d36b' },
  light: { danger: '#b4231a', success: '#1f7a2e', warning: '#e8c53a', 'warning-ink': '#7a5d00' },
}

export function deriveTokens(base: Base, scheme: Scheme): Tokens {
  const bg = scheme === 'dark' ? base.bgDark : base.bgLight
  const { c30, c10 } = base
  // superfícies neutras (só cinza do próprio fundo): a cor 30 fica para o hover.
  // Texto precisa ler em todas; se nem preto/branco puro dá conta (fundo cinza médio), as superfícies encolhem.
  let ink = onColor(bg)
  let surf = { surface: bg, 'surface-2': bg, 'row-hover': bg, nav: bg }
  for (const k of [1, 0.5, 0]) {
    const pull = onColor(bg)
    surf = { surface: mix(bg, pull, 0.04 * k), 'surface-2': mix(bg, pull, 0.075 * k), 'row-hover': mix(bg, c30, 0.14 * k), nav: mix(bg, pull, 0.04 * k) }
    ink = onColor(bg, ...Object.values(surf))
    if (worst(ink, [bg, ...Object.values(surf)]) >= MIN) break
  }
  const on = [bg, ...Object.values(surf)]
  // cores de status pela luminância real do fundo, não pelo esquema escolhido
  const st = STATUS[contrast(bg, '#000000') < contrast(bg, '#ffffff') ? 'dark' : 'light']
  return {
    bg,
    ...surf,
    line: mix(bg, ink, 0.18),
    ink,
    muted: legibleOn(mix(ink, bg, 0.36), on, ink),
    accent: c10,
    'accent-ink': onColor(c10),
    hover: c30,
    'hover-ink': onColor(c30),
    link: legibleOn(c10, on, ink),
    danger: legibleOn(st.danger, on, ink),
    success: legibleOn(st.success, on, ink),
    warning: st.warning,
    'warning-ink': legibleOn(st['warning-ink'], on, ink),
  }
}

export const schemeFor = (mode: Mode, system: Scheme): Scheme => (mode === 'system' ? system : mode)

/** Presets que só existem no escuro (meme: o leonardo não conhece o modo claro). */
export const DARK_ONLY = new Set(['leonardo'])
export const isDarkOnly = (a: Pick<Appearance, 'preset'>) => DARK_ONLY.has(a.preset)

export function resolve(a: Appearance, system: Scheme): { scheme: Scheme; tokens: Tokens; font: string } {
  const scheme = isDarkOnly(a) ? 'dark' : schemeFor(a.mode, system)
  return { scheme, tokens: { ...deriveTokens(a.base, scheme), ...a.advanced?.[scheme] }, font: FONTS[a.font].stack }
}

const MODES: Mode[] = ['system', 'dark', 'light']
export const nextMode = (m: Mode): Mode => MODES[(MODES.indexOf(m) + 1) % MODES.length]

// ---------- validação no cliente (espelha o appearanceSchema do backend) ----------
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isHex = (x: unknown): x is string => typeof x === 'string' && HEX.test(x)

function tokenMap(x: unknown): Partial<Tokens> | undefined {
  if (!isObj(x)) return undefined
  const out: Partial<Tokens> = {}
  for (const t of TOKENS) if (isHex(x[t])) out[t] = (x[t] as string).toLowerCase()
  return out
}

/** Qualquer coisa inválida vira o padrão; tokens desconhecidos do avançado são descartados. */
export function parseAppearance(x: unknown): Appearance {
  if (!isObj(x) || x.v !== 1 || !MODES.includes(x.mode as Mode) || typeof x.preset !== 'string' || !(String(x.font) in FONTS) || !isObj(x.base)) return DEFAULT_APPEARANCE
  const b = x.base
  if (![b.bgDark, b.bgLight, b.c30, b.c10].every(isHex)) return DEFAULT_APPEARANCE
  const lower = (s: unknown) => (s as string).toLowerCase()
  const out: Appearance = {
    v: 1,
    mode: x.mode as Mode,
    preset: /^[a-z0-9-]{1,32}$/.test(x.preset) ? x.preset : 'custom',
    base: { bgDark: lower(b.bgDark), bgLight: lower(b.bgLight), c30: lower(b.c30), c10: lower(b.c10) },
    font: x.font as FontId,
  }
  if (isObj(x.advanced)) {
    const dark = tokenMap(x.advanced.dark)
    const light = tokenMap(x.advanced.light)
    if (dark || light) out.advanced = { ...(dark && { dark }), ...(light && { light }) }
  }
  return out
}

/** Aparência do usuário logado; sem preferência (ou inválida) → padrão, nunca a do usuário anterior. */
export const appearanceFor = (user: { appearance?: unknown } | null): Appearance => (user?.appearance ? parseAppearance(user.appearance) : DEFAULT_APPEARANCE)

export interface CachePayload { mode: Mode; dark: Tokens; light: Tokens; font: string }
/** O que o script inline do index.html lê do localStorage para pintar antes do React. */
export function cachePayload(a: Appearance): CachePayload {
  const tokensFor = (s: Scheme) => ({ ...deriveTokens(a.base, s), ...a.advanced?.[s] })
  return { mode: isDarkOnly(a) ? 'dark' : a.mode, dark: tokensFor('dark'), light: tokensFor('light'), font: FONTS[a.font].stack }
}
