// Aplica a aparência do usuário logado no documento e expõe salvar/rascunho/modo para o painel.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, errorText } from './api'
import { useAuth } from './auth'
import { appearanceFor, cachePayload, DEFAULT_APPEARANCE, isDarkOnly, nextMode, parseAppearance, resolve, type Appearance, type Scheme, type Tokens } from './theme'
import { useToast } from './ui/ui'
import { setFavicon } from './favicon'

const CACHE_KEY = 'uoe.appearance'
const QUERY = '(prefers-color-scheme: dark)'

type Ctx = {
  saved: Appearance
  active: Appearance
  scheme: Scheme
  tokens: Tokens
  setDraft: (a: Appearance | null) => void
  save: (a: Appearance) => Promise<void>
  reset: () => Promise<void>
  cycleMode: () => Promise<void>
}
const AppearanceCtx = createContext<Ctx>(null!)
export const useAppearance = () => useContext(AppearanceCtx)

function useSystemScheme(): Scheme {
  const [s, setS] = useState<Scheme>(() => (matchMedia(QUERY).matches ? 'dark' : 'light'))
  useEffect(() => {
    const mq = matchMedia(QUERY)
    const on = () => setS(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return s
}

function paint(tokens: Tokens, font: string, scheme: Scheme) {
  const s = document.documentElement.style
  for (const [k, v] of Object.entries(tokens)) s.setProperty(`--t-${k}`, v)
  s.setProperty('--t-font', font)
  s.colorScheme = scheme
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const toast = useToast()
  const system = useSystemScheme()
  // sem usuário (tela de login) não repinta: fica o que o script inline pintou a partir do cache
  const [saved, setSaved] = useState<Appearance | null>(null)
  const [draft, setDraft] = useState<Appearance | null>(null)

  useEffect(() => {
    setSaved(user ? appearanceFor(user) : null)
    setDraft(null)
  }, [user])

  const active = draft ?? saved ?? DEFAULT_APPEARANCE
  const resolved = useMemo(() => resolve(active, system), [active, system])

  useEffect(() => {
    if (!saved && !draft) return
    paint(resolved.tokens, resolved.font, resolved.scheme)
  }, [resolved, saved, draft])

  // ícone da aba nas cores do preset, sempre com o fundo do modo escuro (fundo claro some na aba);
  // inclui o rascunho da tela Aparência, para ver como fica
  useEffect(() => setFavicon({ bg: active.base.bgDark, accent: active.base.c10 }), [active])

  // só o salvo vai para o cache (o rascunho da tela Aparência não)
  useEffect(() => {
    if (saved) localStorage.setItem(CACHE_KEY, JSON.stringify(cachePayload(saved)))
  }, [saved])

  const save = useCallback(async (a: Appearance) => {
    const stored = await api<unknown>('/v1/users/me/appearance', { method: 'PUT', json: a })
    setSaved(parseAppearance(stored))
    setDraft(null)
  }, [])

  const reset = useCallback(async () => {
    await api<void>('/v1/users/me/appearance', { method: 'DELETE' })
    setSaved(DEFAULT_APPEARANCE)
    setDraft(null)
  }, [])

  const cycleMode = useCallback(async () => {
    const cur = draft ?? saved
    if (cur && isDarkOnly(cur) && nextMode(cur.mode) !== 'dark') leonardoGlitch(toast)
    if (draft) return setDraft({ ...draft, mode: nextMode(draft.mode) })
    if (!saved) return
    const before = saved
    const next = { ...saved, mode: nextMode(saved.mode) }
    setSaved(next)
    try {
      await save(next)
    } catch (err) {
      setSaved(before)
      toast(`Não deu para salvar o modo. ${errorText(err)}`, 'danger')
    }
  }, [draft, saved, save, toast])

  const value: Ctx = { saved: saved ?? DEFAULT_APPEARANCE, active, scheme: resolved.scheme, tokens: resolved.tokens, setDraft, save, reset, cycleMode }
  return <AppearanceCtx.Provider value={value}>{children}</AppearanceCtx.Provider>
}

/**
 * Meme: com o preset leonardo, tentar sair do modo escuro faz a tela "bugar" (index.css,
 * .leonardo-glitch) e continua tudo escuro. Quem pede menos movimento só vê o aviso.
 */
export function leonardoGlitch(toast: ReturnType<typeof useToast>) {
  const root = document.documentElement
  root.classList.remove('leonardo-glitch')
  void root.offsetWidth // reinicia a animação se clicar de novo
  root.classList.add('leonardo-glitch')
  window.setTimeout(() => root.classList.remove('leonardo-glitch'), 600)
  toast('ERRO: leonardo não reconhece o modo claro.', 'danger')
}
