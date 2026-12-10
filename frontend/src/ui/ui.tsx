import { Children, createContext, Fragment, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'
import { IconArrowDown, IconPlus, IconRefresh } from './icons'
import { navigate } from '../router'
import { paginate } from '../paging'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------- Botão ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
// Flat mono: primário e perigo são blocos chapados (hover só sublinha); o resto é um [link] (hover = bloco "hover" sublinhado).
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent font-bold text-accent-ink',
  secondary: 'text-link before:content-["["] after:content-["]"] hover:bg-hover hover:text-hover-ink disabled:hover:bg-transparent disabled:hover:text-link',
  ghost: 'text-link hover:bg-hover hover:text-hover-ink disabled:hover:bg-transparent disabled:hover:text-link',
  danger: 'bg-danger font-bold text-bg',
}
export function Button({ variant = 'secondary', pending, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; pending?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cx(
        'inline-flex min-h-9 items-center justify-center gap-1.5 px-2.5 text-sm hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline',
        VARIANTS[variant],
        className,
      )}
    >
      {pending && <Spinner />}
      {children}
    </button>
  )
}

export const Spinner = () => <span aria-hidden="true" className="inline-block w-[1ch] animate-pulse">_</span>

// ---------- Campos ----------
/** `help`: explicação num [?] ao lado do rótulo (balão no hover/foco), para não ocupar linha embaixo do campo. */
export function Field({ label, hint, help, error, children }: { label: string; hint?: ReactNode; help?: string; error?: string; children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const helpId = help ? `${id}-help` : undefined
  const errId = error ? `${id}-err` : undefined
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-sm text-muted">{label}</label>
        {help && <Help id={helpId!} text={help} />}
      </span>
      {children({ id, describedBy: [hintId, helpId, errId].filter(Boolean).join(' ') || undefined, invalid: !!error })}
      {hint && <p id={hintId} className="text-xs text-muted">{hint}</p>}
      {error && <p id={errId} className="text-xs text-danger">{error}</p>}
    </div>
  )
}

const inputCls = 'h-9 w-full min-w-0 border-b-2 border-line bg-surface px-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none aria-[invalid=true]:border-danger'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, className)} />
/** Select com a seta numa caixinha à direita, separada por uma borda (estilo terminal). */
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <span className={cx('relative flex w-full min-w-0', className)}>
    <select {...p} className={cx(inputCls, 'peer appearance-none pr-11 disabled:cursor-not-allowed disabled:text-muted')} />
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 grid w-9 place-items-center border-b-2 border-l-2 border-line text-[10px] text-link peer-focus:border-accent peer-disabled:text-muted">▼</span>
  </span>
)

/** `tip`: explicação ao passar o mouse (não ocupa espaço, então não empurra o layout quando muda). */
export function Checkbox({ label, hint, tip, help, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; tip?: string; help?: string }) {
  const helpId = useId()
  const box = (
    <label title={tip} className="flex cursor-pointer items-start gap-3 py-1 has-disabled:cursor-not-allowed">
      {/* quadrado com contorno; marcado = quadrado cheio por dentro, com uma folga da cor do fundo */}
      <input
        type="checkbox"
        aria-description={tip}
        aria-describedby={help ? helpId : undefined}
        {...p}
        className="mt-0.5 size-4 shrink-0 cursor-pointer appearance-none border-2 border-accent bg-transparent checked:bg-accent checked:shadow-[inset_0_0_0_2px_var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hover disabled:cursor-not-allowed disabled:border-line disabled:checked:bg-line"
      />
      <span className="text-sm">
        <span className="font-bold">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  )
  if (!help) return box
  // [?] fora do <label>: clicar nele não marca a caixa
  return <span className="flex items-start gap-1.5">{box}<span className="pt-1"><Help id={helpId} text={help} /></span></span>
}

/**
 * Balão ancorado num elemento: aparece no hover e no foco do teclado; o texto também é lido
 * pelo leitor de tela. Vai para a camada de cima (Popover API), então diálogo com rolagem não corta.
 */
export function Tip({ text, children, label, className, id, onlyIfClipped, onClick, hint }: { text: string; children: ReactNode; label?: string; className?: string; id?: string; onlyIfClipped?: boolean; onClick?: () => void; hint?: string }) {
  const ownId = useId().replace(/:/g, '')
  const tipId = id ?? `tip-${ownId}`
  const anchor = useRef<HTMLElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const show = () => {
    const a = anchor.current, t = tip.current
    if (!a || !t) return
    // texto que coube inteiro não precisa de balão
    if (onlyIfClipped && a.scrollWidth <= a.clientWidth) return
    if (!t.matches(':popover-open')) t.showPopover()
    const r = a.getBoundingClientRect()
    const below = r.bottom + 6 + t.offsetHeight <= window.innerHeight
    t.style.top = `${below ? r.bottom + 6 : r.top - 6 - t.offsetHeight}px`
    t.style.left = `${Math.min(Math.max(8, r.left), window.innerWidth - t.offsetWidth - 8)}px`
  }
  const hide = () => { if (tip.current?.matches(':popover-open')) tip.current.hidePopover() }
  const Anchor = onClick ? 'button' : 'span'
  return (
    <>
      <Anchor
        ref={anchor as never}
        // com onClick vira botão de verdade; sem, um span com balão
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        // fora da navegação por Tab (atrapalhava quem preenche o formulário); clique e toque ainda focam e abrem
        tabIndex={-1}
        aria-label={label}
        aria-describedby={tipId}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(e) => e.key === 'Escape' && hide()}
        className={cx(onClick ? 'cursor-pointer text-left hover:underline' : 'cursor-help', className)}
      >
        {children}
      </Anchor>
      <span ref={tip} id={tipId} role="tooltip" popover="manual" className="pointer-events-none fixed m-0 w-max max-w-96 border-0 bg-ink px-2.5 py-1.5 text-xs font-normal break-words text-bg">
        {/* o que o clique faz, em cima e numa linha própria (na mesma linha empurrava o texto a quebrar).
            Azul invertido como o balão: claro no tema escuro (azul escuro), escuro no claro (azul claro). */}
        {hint && <span aria-hidden="true" className="mb-0.5 block font-bold text-[light-dark(#7193cb,#1954b3)]">[{hint}]</span>}
        {text}
      </span>
    </>
  )
}

/** Texto que corta com "…" na largura da coluna; o valor inteiro aparece num balão (hover ou toque). */
/**
 * Texto que corta com "…": balão com o texto inteiro.
 * `copy`: só para valores que a pessoa cola em outro lugar (pasta, email, identificador); aí o balão aparece sempre,
 * com [clique p/ copiar], e clicar copia. Nome, descrição e afins ficam sem.
 */
export function Clip({ text, className, copy: copyable }: { text: string; className?: string; copy?: boolean }) {
  const toast = useToast()
  const copy = () => navigator.clipboard.writeText(text).then(
    () => toast('Copiado.', 'success', text),
    () => toast('Não deu para copiar; selecione o texto e copie na mão.', 'danger'),
  )
  const cls = cx('block max-w-full min-w-0 truncate', className)
  if (!copyable) return <Tip text={text} onlyIfClipped className={cls}>{text}</Tip>
  return <Tip text={text} hint="clique p/ copiar" onClick={() => void copy()} className={cls}>{text}</Tip>
}

/** [?] com balão de ajuda (Tip). */
export const Help = ({ id, text }: { id?: string; text: string }) => (
  <Tip id={id} text={text} label="Ajuda" className="text-xs text-link hover:bg-hover hover:text-hover-ink focus-visible:bg-hover focus-visible:text-hover-ink">[?]</Tip>
)

/** Busca com o [×] nosso (o nativo não tem hover): limpa e devolve o foco ao campo. */
export function SearchInput({ value, onValue, className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onValue: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <span className={cx('relative flex w-full min-w-0', className)}>
      <input
        ref={ref}
        type="search"
        {...p}
        value={value}
        onChange={(e) => onValue(e.target.value)}
        className={cx(inputCls, 'pr-10 [&::-webkit-search-cancel-button]:appearance-none')}
      />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => { onValue(''); ref.current?.focus() }}
          className="absolute inset-y-1 right-1 grid w-8 cursor-pointer place-items-center text-link hover:bg-hover hover:text-hover-ink focus-visible:bg-hover focus-visible:text-hover-ink"
        >
          ×
        </button>
      )}
    </span>
  )
}

/**
 * Balão que segue o mouse sobre uma área (mesmo visual do [?]). Sem `text`, não faz nada.
 * Serve para explicar por que uma área está travada: controles desativados não disparam eventos,
 * então quem usa deixa a área com pointer-events-none e o balão escuta no invólucro.
 */
export function HoverTip({ text, children, className }: { text?: string; children: ReactNode; className?: string }) {
  const tip = useRef<HTMLSpanElement>(null)
  const move = (e: React.MouseEvent) => {
    const t = tip.current
    if (!t || !text) return
    if (!t.matches(':popover-open')) t.showPopover()
    const below = e.clientY + 18 + t.offsetHeight <= window.innerHeight
    t.style.top = `${below ? e.clientY + 18 : e.clientY - 10 - t.offsetHeight}px`
    t.style.left = `${Math.min(Math.max(8, e.clientX + 12), window.innerWidth - t.offsetWidth - 8)}px`
  }
  const hide = () => { if (tip.current?.matches(':popover-open')) tip.current.hidePopover() }
  return (
    <div className={className} onMouseMove={move} onMouseLeave={hide}>
      {children}
      {text && (
        <span ref={tip} role="tooltip" popover="manual" className="pointer-events-none fixed m-0 w-max max-w-72 border-0 bg-ink px-2.5 py-1.5 text-xs text-bg">
          {text}
        </span>
      )}
    </div>
  )
}

/** Separador entre as partes de uma linha de resumo: "status // resultado // quando". O leitor de tela pula. */
export const Sep = () => <span aria-hidden="true" className="text-muted/60">//</span>
/** Linha com partes separadas por //, alinhadas pela base do texto (selos são menores). */
export function Parts({ children }: { children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean)
  return (
    <span className="inline-flex flex-wrap items-baseline gap-2">
      {items.map((c, i) => <Fragment key={i}>{i > 0 && <Sep />}{c}</Fragment>)}
    </span>
  )
}

/**
 * Alterações não salvas: barra fixa no rodapé da TELA (não da seção), em amarelo, enquanto houver
 * alteração. Não some ao rolar para outra parte da página. Fechar/recarregar a aba pede confirmação.
 * form: id do <form> (o salvar vira submit dele); sem form, usa onSave.
 */
export function UnsavedBar({ dirty, pending, onDiscard, onSave, form }: { dirty: boolean; pending?: boolean; onDiscard: () => void; onSave?: () => void; form?: string }) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  if (!dirty) return null
  return (
    <>
      {/* espaço para a barra não cobrir o fim da página */}
      <div aria-hidden="true" className="h-20" />
      <div role="region" aria-label="Alterações não salvas" className="fixed inset-x-0 bottom-0 z-40 animate-[toast-in_.18s_ease-out] border-t-2 border-warning bg-[color-mix(in_oklab,var(--color-warning)_16%,var(--color-bg))] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-bold text-warning-ink"><span aria-hidden="true">!</span> Você tem alterações não salvas.</p>
          <div className="flex gap-2">
            <Button onClick={onDiscard} disabled={pending}>Descartar</Button>
            <Button variant="primary" type={form ? 'submit' : 'button'} form={form} onClick={form ? undefined : onSave} pending={pending}>Salvar</Button>
          </div>
        </div>
      </div>
    </>
  )
}

/**
 * Cabeçalho de coluna que ordena (mesmo visual da lista de usuários): clicar ordena por ela,
 * de novo inverte. A coluna ativa fica em negrito com ▲/▼.
 */
export function SortTh<K extends string>({ k, label, sort, onSort, className }: { k: K; label: string; sort: { key: K; dir: 'asc' | 'desc' }; onSort: (k: K) => void; className?: string }) {
  const on = sort.key === k
  return (
    <th className={className} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cx('-mx-1 inline-flex cursor-pointer items-center gap-1 px-1 hover:bg-hover hover:text-hover-ink', on ? 'font-bold text-ink' : 'text-muted')}
      >
        {label}
        <span aria-hidden="true" className="w-3 text-[10px] text-link">{on ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
      </button>
    </th>
  )
}

// ---------- Paginação ----------
/**
 * Pagina no navegador (a API entrega a lista inteira). `reset`: mudou (busca, filtro, ordem) → volta à página 1.
 * ponytail: tudo vem num GET só; paginar na API se as listas passarem de alguns milhares.
 */
export function usePaged<T>(rows: T[], reset: string, label: string) {
  const [st, setSt] = useState({ page: 1, reset })
  const p = paginate(rows, st.reset === reset ? st.page : 1)
  const go = (page: number) => setSt({ page: Math.min(Math.max(1, page), p.pages), reset })
  // digitou a página: Enter ou sair do campo pula; texto inválido volta para a atual
  const jump = (el: HTMLInputElement) => {
    const n = Number.parseInt(el.value, 10)
    if (Number.isNaN(n)) el.value = String(p.page)
    else { go(n); el.value = String(Math.min(Math.max(1, n), p.pages)) }
  }
  // vai em cima da lista: a altura das linhas muda de página para página e não pode tirar os botões de baixo do mouse
  const pager = p.pages > 1 && (
    <nav aria-label={`Páginas de ${label}`} className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted" aria-live="polite">{p.from}–{p.to} de {rows.length}</span>
      <span className="flex items-center">
        <Button onClick={() => go(1)} disabled={p.page === 1} aria-label="Primeira página">&lt;&lt;</Button>
        <Button onClick={() => go(p.page - 1)} disabled={p.page === 1} aria-label="Página anterior">&lt;</Button>
        {/* página atual entre [] como os links: dá para digitar e pular direto */}
        <label className="inline-flex min-h-9 cursor-text items-center px-2.5 text-link tabular-nums before:content-['['] after:content-[']'] focus-within:bg-hover focus-within:text-hover-ink hover:bg-hover hover:text-hover-ink">
          <input
            key={p.page}
            defaultValue={p.page}
            inputMode="numeric"
            aria-label={`Página, de ${p.pages}`}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => e.key === 'Enter' && jump(e.currentTarget)}
            onBlur={(e) => jump(e.currentTarget)}
            style={{ width: `${String(p.pages).length}ch` }}
            className="bg-transparent text-right underline decoration-dotted focus:outline-none"
          />
          <span aria-hidden="true">/{p.pages}</span>
        </label>
        <Button onClick={() => go(p.page + 1)} disabled={p.page === p.pages} aria-label="Próxima página">&gt;</Button>
        <Button onClick={() => go(p.pages)} disabled={p.page === p.pages} aria-label="Última página">&gt;&gt;</Button>
      </span>
    </nav>
  )
  return { rows: p.rows, pager }
}

// ---------- Selo ----------
// warning tem fundo (destaque, ex.: simulação); caution é só o texto amarelo (um status, ex.: interrompida)
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'caution' | 'danger'
const TONES: Record<Tone, string> = {
  neutral: 'text-muted',
  accent: 'text-link',
  success: 'text-success',
  warning: 'bg-warning px-1.5 text-[#141414]',
  caution: 'text-warning-ink',
  danger: 'text-danger',
}
/** Status na ponta direita das tabelas, alinhado à esquerda (colchetes em coluna): [ativo] verde, [inativo]/[revogado] vermelho. */
/** Com `onToggle`, vira botão: clicar desativa (ou reativa). `name` entra no rótulo para o leitor de tela. */
export function Status({ active, off = 'inativo', name, onToggle }: { active: boolean; off?: string; name?: string; onToggle?: () => void }) {
  const cls = cx("text-sm whitespace-nowrap before:content-['['] after:content-[']']", active ? 'text-success' : 'text-danger')
  const text = active ? 'ativo' : off
  if (!onToggle) return <span className={cls}>{text}</span>
  const action = active ? 'desativar' : 'reativar'
  return (
    <button type="button" onClick={onToggle} title={`Clique para ${action}`} aria-label={`${text}: ${action}${name ? ` ${name}` : ''}`} className={cx(cls, 'cursor-pointer hover:bg-hover hover:text-hover-ink hover:underline')}>
      {text}
    </button>
  )
}

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx('inline-flex shrink-0 items-center text-xs font-bold whitespace-nowrap uppercase', TONES[tone])}>{children}</span>
)

// ---------- Estados ----------
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-11 animate-pulse bg-surface-2" />)}
    </div>
  )
}

/** Sem cartão tracejado: ícone, frase e ação soltos na página. */
/** Lista vazia: caixa tracejada com ∅ (o ## é dos títulos; aqui não começa seção nenhuma). */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex gap-3 border border-dashed border-line px-4 py-4">
      <span aria-hidden="true" className="text-lg leading-6 text-muted">∅</span>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <p className="leading-6">{title}</p>
        {children && <p className="text-sm text-muted">{children}</p>}
        {action && <div className="-ml-2.5 mt-1">{action}</div>}
      </div>
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 py-10">
      <p className="font-bold"><span className="text-danger">!!</span> Não deu para carregar</p>
      <p className="max-w-sm text-sm text-muted [overflow-wrap:anywhere]">{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && <Button className="mt-2" onClick={onRetry}>Tentar de novo</Button>}
    </div>
  )
}

export function Alert({ tone = 'warning', children }: { tone?: 'warning' | 'danger' | 'accent'; children: ReactNode }) {
  // mesmo visual dos avisos do index e dos toasts: fundo tingido do tom, contorno à esquerda
  const t = { warning: 'text-warning-ink [--t:var(--color-warning)]', danger: 'text-danger [--t:var(--color-danger)]', accent: 'text-link [--t:var(--color-link)]' }[tone]
  return (
    <div className={cx('flex gap-3 border-l-2 border-[var(--t)] bg-[color-mix(in_oklab,var(--t)_14%,var(--color-bg))] px-3.5 py-2.5 text-sm', t)}>
      <b aria-hidden="true">!</b>
      <div className="min-w-0 text-ink">{children}</div>
    </div>
  )
}

// ---------- Avisos (toasts) ----------
type ToastTone = 'success' | 'info' | 'warning' | 'danger'
type Toast = { id: number; text: string; tone: ToastTone; detail?: string }
const ToastCtx = createContext<(text: string, tone?: ToastTone, detail?: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

// cor do tom em três intensidades: fundo tingido, contorno e texto
// marca entre colchetes, como o resto do painel (sem ícones)
const TOAST_TONE: Record<ToastTone, { mark: string; cls: string }> = {
  success: { mark: '[sucesso]', cls: 'text-success [--t:var(--color-success)]' },
  info: { mark: '[i]', cls: 'text-link [--t:var(--color-link)]' },
  warning: { mark: '[!]', cls: 'text-warning-ink [--t:var(--color-warning)]' },
  danger: { mark: '[erro]', cls: 'text-danger [--t:var(--color-danger)]' },
}

/** Toasts no canto superior direito: [marca] título [x] numa linha; o detalhe, se houver, embaixo, rente à esquerda. Clique fecha. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const close = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback((text: string, tone: ToastTone = 'success', detail?: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone, detail }])
    setTimeout(() => close(id), tone === 'success' || tone === 'info' ? 4000 : 8000)
  }, [close])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed top-3 right-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => close(t.id)}
            aria-label={`${t.text}${t.detail ? `. ${t.detail}` : ''}. Fechar`}
            className={cx(
              'pointer-events-auto flex animate-[toast-in_.18s_ease-out] flex-col gap-1 border border-[color-mix(in_oklab,var(--t)_45%,transparent)] bg-[color-mix(in_oklab,var(--t)_14%,var(--color-bg))] px-3 py-2.5 text-left text-sm [overflow-wrap:anywhere]',
              TOAST_TONE[t.tone].cls,
            )}
          >
            <span className="flex w-full items-start gap-2 font-bold">
              {/* marca no mesmo fluxo do título: se ele quebrar, a linha seguinte volta à borda esquerda */}
              <span className="min-w-0 flex-1"><span aria-hidden="true">{TOAST_TONE[t.tone].mark}</span> {t.text}</span>
              <span aria-hidden="true" className="whitespace-nowrap">[x]</span>
            </span>
            {t.detail && <span className="block text-ink/80">{t.detail}</span>}
          </button>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ---------- Diálogo (nativo: foco preso, Esc fecha) ----------
/** sticky: só fecha pelos botões do rodapé (sem Esc, clique fora ou [x]); para conteúdo que não pode se perder. */
export function Dialog({ open, onClose, title, children, footer, sticky, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; sticky?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => sticky && e.preventDefault()}
      onClick={(e) => !sticky && e.target === ref.current && onClose()}
      className={cx('m-auto bg-surface-2 p-0 text-ink', wide ? 'w-[min(46rem,calc(100vw-1.5rem))]' : 'w-[min(32rem,calc(100vw-1.5rem))]')}
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-center justify-between gap-3 bg-accent px-3 py-2 text-accent-ink">
            <h2 id={titleId} className="text-sm font-bold lowercase">{title}</h2>
            {!sticky && <button type="button" onClick={onClose} aria-label="Fechar" className="bg-danger px-1.5 font-bold text-bg hover:underline">[x]</button>}
          </header>
          <div className="overflow-y-auto px-4 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-1 px-4 pb-4">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel, pending }: { open: boolean; title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; pending?: boolean }) {
  return (
    <Dialog open={open} onClose={onCancel} title={title} footer={<><Button onClick={onCancel}>Cancelar</Button><Button variant="danger" pending={pending} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="text-sm">{children}</div>
    </Dialog>
  )
}

// ---------- Ações da linha ----------
export type RowAction = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }

/** Computador: botão "..." com menu ancorado (Popover API: Esc e clique fora fecham sozinhos). */
export function RowMenu({ label, actions }: { label: string; actions: RowAction[] }) {
  const id = useId().replace(/:/g, '')
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const place = (e: React.ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== 'open' || !btn.current || !menu.current) return
    const r = btn.current.getBoundingClientRect()
    const h = menu.current.offsetHeight
    // embaixo do botão; se não couber (linha perto do fim da tela), em cima dele
    const below = r.bottom + 4 + h <= window.innerHeight - 8
    menu.current.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - 4 - h)}px`
    menu.current.style.left = `${Math.max(8, r.right - menu.current.offsetWidth)}px`
    menu.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }
  return (
    <>
      {/* caixinha com seta, a mesma do select */}
      <button ref={btn} type="button" popoverTarget={id} aria-label={label} aria-haspopup="menu" className="grid size-7 place-items-center border-2 border-line text-[10px] text-link hover:border-hover hover:bg-hover hover:text-hover-ink">
        ▼
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" onToggle={place} className="fixed m-0 min-w-44 bg-surface-2 p-1 text-ink">
        {actions.map((a, i) => (
          <button
            key={a.label}
            type="button"
            role="menuitem"
            disabled={a.disabled}
            onClick={() => { menu.current?.hidePopover(); a.onSelect() }}
            className={cx('flex w-full px-3 py-2 text-left text-sm hover:bg-hover hover:text-hover-ink hover:underline disabled:opacity-40', a.danger && 'text-danger', a.danger && i > 0 && 'mt-1')}
          >
            {a.label}
          </button>
        ))}
      </div>
    </>
  )
}

/** Celular: folha de baixo com as opções; "Apagar" por último, separado, e "Cancelar". */
export function ActionSheet({ open, title, actions, onClose }: { open: boolean; title: string; actions: RowAction[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (open && d && !d.open) d.showModal()
    if (!open && d?.open) d.close()
  }, [open])
  const safe = actions.filter((a) => !a.danger)
  const danger = actions.filter((a) => a.danger)
  const item = (a: RowAction) => (
    <button key={a.label} type="button" disabled={a.disabled} onClick={() => { onClose(); a.onSelect() }} className={cx('h-12 w-full text-base active:bg-hover active:text-hover-ink disabled:opacity-40', a.danger ? 'text-danger' : 'text-ink')}>
      {a.label}
    </button>
  )
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} className="m-0 mt-auto w-full max-w-none bg-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {open && (
        <div className="flex flex-col gap-2">
          <div className="bg-surface-2 p-1">
            <p className="truncate px-3 pt-2 pb-1 text-center text-xs text-muted">{title}</p>
            {safe.map(item)}
            {danger.length > 0 && <div className="mt-1 bg-surface pt-1">{danger.map(item)}</div>}
          </div>
          <button type="button" onClick={onClose} className="h-12 w-full bg-accent text-base font-bold text-accent-ink">Cancelar</button>
        </div>
      )}
    </dialog>
  )
}

/** Toque = onTap; segurar ~480 ms = onLongPress. Movimento cancela (é rolagem). */
export function useLongPress(onLongPress: () => void, onTap: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fired = useRef(false)
  const start = useRef({ x: 0, y: 0 })
  const cancel = () => clearTimeout(timer.current)
  // Ao soltar depois de segurar, o navegador dispara um click no que estiver sob o dedo
  // (o fundo da folha que acabou de abrir, que a fecharia). Engole esse click.
  const swallowNextClick = () => {
    const swallow = (e: Event) => { e.stopPropagation(); e.preventDefault() }
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400)
  }
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      timer.current = setTimeout(() => {
        fired.current = true
        navigator.vibrate?.(10)
        onLongPress()
      }, 480)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel()
    },
    onPointerUp: () => {
      cancel()
      if (fired.current) swallowNextClick()
    },
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { if (!fired.current) onTap() },
  }
}

// ---------- Botão flutuante (só celular) ----------
export const Fab = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} onClick={onClick} className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center bg-accent text-accent-ink sm:hidden">
    <IconPlus className="size-6" />
  </button>
)

// ---------- Atualizar ----------
/** Só no computador. Wrapper porque `hidden` no próprio botão perde para o `inline-flex` dele. */
export const DesktopOnly = ({ children }: { children: ReactNode }) => <span className="hidden sm:contents">{children}</span>

/** Botão de atualizar: só computador. No celular o gesto é puxar para atualizar. */
export const RefreshButton = ({ onClick, pending }: { onClick: () => void; pending?: boolean }) => (
  <DesktopOnly>
    <Button variant="ghost" onClick={onClick} disabled={pending} aria-label="Atualizar" className="px-2.5">
      <IconRefresh className={pending ? 'animate-spin' : ''} />
    </Button>
  </DesktopOnly>
)

const PULL_LIMIT = 72

/**
 * Puxar para atualizar (abaixo de `sm`). Só arma no topo da página; resistência 0,5;
 * precisa chegar no limite para valer. Não aplica transform no conteúdo (quebraria o botão flutuante).
 */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const startY = useRef<number | null>(null)
  const pullRef = useRef(0)
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh

  useEffect(() => {
    if (!window.matchMedia('(max-width: 639px)').matches) return
    const down = (e: TouchEvent) => { startY.current = window.scrollY === 0 && !busy ? e.touches[0].clientY : null }
    const move = (e: TouchEvent) => {
      if (startY.current === null) return
      const d = Math.max(0, (e.touches[0].clientY - startY.current) * 0.5)
      pullRef.current = Math.min(d, PULL_LIMIT * 1.4)
      setPull(pullRef.current)
    }
    const up = () => {
      if (startY.current === null) return
      startY.current = null
      const armed = pullRef.current >= PULL_LIMIT
      pullRef.current = 0
      setPull(0)
      if (armed) {
        setBusy(true)
        void refresh.current().finally(() => setBusy(false))
      }
    }
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', up)
    return () => {
      window.removeEventListener('touchstart', down)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', up)
    }
  }, [busy])

  const armed = pull >= PULL_LIMIT
  const show = busy || pull > 4
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-14 z-40 flex justify-center sm:hidden" style={{ height: show ? (busy ? 48 : pull) : 0 }}>
        {show && (
          <span className={cx('mt-auto grid size-9 place-items-center', armed || busy ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-muted')}>
            {busy ? <Spinner /> : <IconArrowDown className={cx('transition-transform', armed && 'rotate-180')} />}
          </span>
        )}
      </div>
      {children}
    </>
  )
}

// ---------- Grupo segmentado ----------
/** Classes de um grupo segmentado (contorno em volta, ativo preenchido). Também servem para links, como na barra de seções. */
export const segGroupCls = 'inline-flex flex-wrap border-2 border-accent'
export const segItemCls = (active: boolean) =>
  cx('px-2.5 py-0.5 text-sm whitespace-nowrap', active ? 'bg-accent font-bold text-accent-ink' : 'text-link hover:bg-hover hover:text-hover-ink hover:underline')

/** Escolha única entre poucas opções, lado a lado. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className={segGroupCls}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} className={segItemCls(value === o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- Layout ----------
/** Profundidade de seção: 0 numa página comum; 1 dentro de <SectionedPage>. Os títulos descem um nível sozinhos. */
const SectionDepth = createContext(0)

/**
 * Cabeçalho de página: título + ações em cima; no celular, o que vier em `below` (busca) ganha linha própria.
 * Dentro de uma seção vira o cabeçalho da seção: faixa com o título, sem repetir o estilo de página.
 */
/** Régua de traços no lugar de uma linha contínua (decorativa: o leitor de tela pula). */
export const DashRule = ({ className }: { className?: string }) => (
  <div aria-hidden="true" className={cx('overflow-hidden text-sm leading-none whitespace-nowrap text-line select-none', className)}>{'-'.repeat(400)}</div>
)

export function PageHeader({ title, description, actions, below }: { title: string; description?: ReactNode; actions?: ReactNode; below?: ReactNode }) {
  const depth = useContext(SectionDepth)
  if (depth > 0) {
    return (
      <div className="mb-6 flex flex-col gap-3">
        <div className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold lowercase"><span className="text-link">###</span> {title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </div>
        <DashRule />
        {below}
      </div>
    )
  }
  return (
    <div className="mb-8 flex flex-col gap-3">
      {/* ações sempre à direita do título (no celular, embaixo); descrição longa quebra linha em vez de empurrar os botões */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-bold lowercase"><span className="text-link">##</span> {title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {below}
    </div>
  )
}

export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  const depth = useContext(SectionDepth)
  const H = depth > 0 ? 'h3' : 'h2'
  return (
    <section className={cx(depth > 0 && title && 'sm:-ml-4 sm:border-l-2 sm:border-line sm:pl-[calc(1rem-2px)]', className)}>
      {title && (
        <header className="mb-2 flex items-center justify-between gap-3">
          <H className="text-sm font-bold lowercase"><span className="text-link">{depth > 0 ? '####' : '##'}</span> {title}</H>
          {actions}
        </header>
      )}
      <div>{children}</div>
    </section>
  )
}

export type PageSection = { id: string; label: string; node: ReactNode }

/**
 * Página com seções: título, uma barra de seções presa no topo (marca a seção em que você está)
 * e as seções uma embaixo da outra. `base` + id dá o link de cada seção (/accounts/centrals), e `current`
 * vem da rota: abrir esse link rola até a seção.
 */
export function SectionedPage({ title, base, current, sections }: { title: string; base: string; current?: string; sections: PageSection[] }) {
  const [active, setActive] = useState(current ?? sections[0]?.id)
  const refs = useRef<Record<string, HTMLElement | null>>({})

  const go = useCallback((id: string, smooth: boolean) => {
    refs.current[id]?.scrollIntoView({ behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto', block: 'start' })
    setActive(id)
  }, [])

  // link direto (/accounts/centrals) ou troca de seção pela rota: rola até ela
  useEffect(() => { if (current) go(current, false) }, [current, go])

  // marca a seção que está na faixa de cima da tela
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (top) setActive(top.target.id.replace(/^sec-/, ''))
      },
      { rootMargin: '-15% 0px -70% 0px' },
    )
    Object.values(refs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [sections.length])

  return (
    <>
      <h1 className="text-sm font-bold lowercase"><span className="text-link">##</span> {title}</h1>
      <nav aria-label={`Seções de ${title}`} className="sticky top-0 z-20 -mx-4 mt-3 mb-8 bg-bg px-4 py-2">
        <div className={segGroupCls}>
        {sections.map((s) => (
          <a
            key={s.id}
            href={`${base}/${s.id}`}
            aria-current={active === s.id ? 'location' : undefined}
            // troca o endereço sem empilhar histórico nem voltar ao topo, e rola até a seção
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
              e.preventDefault()
              navigate(`${base}/${s.id}`, { replace: true })
              go(s.id, true)
            }}
            className={segItemCls(active === s.id)}
          >
            {s.label}
          </a>
        ))}
        </div>
      </nav>
      <SectionDepth.Provider value={1}>
        {/* entre uma seção e a próxima, um separador ///// (decorativo: o leitor de tela pula) */}
        <div className="flex flex-col gap-12">
          {sections.map((s, i) => (
            <Fragment key={s.id}>
              {i > 0 && <div aria-hidden="true" className="overflow-hidden text-sm whitespace-nowrap text-line select-none">{'/'.repeat(400)}</div>}
              <section id={`sec-${s.id}`} ref={(el) => { refs.current[s.id] = el }} aria-label={s.label} className="scroll-mt-16">
                {s.node}
              </section>
            </Fragment>
          ))}
        </div>
      </SectionDepth.Provider>
    </>
  )
}

export { cx, IconPlus }
