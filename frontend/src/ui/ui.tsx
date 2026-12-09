import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'
import { IconAlert, IconArrowDown, IconInbox, IconMore, IconPlus, IconRefresh, IconX } from './icons'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------- Botão ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110',
  secondary: 'bg-surface border border-line text-ink hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger text-white hover:brightness-110',
}
export function Button({ variant = 'secondary', pending, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; pending?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cx(
        'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-[background-color,filter] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9',
        VARIANTS[variant],
        className,
      )}
    >
      {pending && <Spinner />}
      {children}
    </button>
  )
}

export const Spinner = () => <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />

// ---------- Campos ----------
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, describedBy: [hintId, errId].filter(Boolean).join(' ') || undefined, invalid: !!error })}
      {hint && <p id={hintId} className="text-xs text-muted">{hint}</p>}
      {error && <p id={errId} className="text-xs text-danger">{error}</p>}
    </div>
  )
}

const inputCls = 'h-10 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 aria-[invalid=true]:border-danger sm:h-9'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, className)} />
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pr-8', className)} />

export function Checkbox({ label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" {...p} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  )
}

// ---------- Selo ----------
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent/12 text-accent',
  success: 'bg-success/12 text-success',
  warning: 'bg-warning/14 text-warning',
  danger: 'bg-danger/12 text-danger',
}
export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone])}>{children}</span>
)

// ---------- Estados ----------
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-surface-2" />)}
    </div>
  )
}

/** Sem cartão tracejado: ícone, frase e ação soltos na página. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      <IconInbox className="mb-1 size-8 text-muted" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      <IconAlert className="mb-1 size-8 text-danger" />
      <p className="font-medium">Não deu para carregar</p>
      <p className="max-w-sm text-sm text-muted [overflow-wrap:anywhere]">{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && <Button className="mt-3" onClick={onRetry}>Tentar de novo</Button>}
    </div>
  )
}

export function Alert({ tone = 'warning', children }: { tone?: 'warning' | 'danger' | 'accent'; children: ReactNode }) {
  const color = { warning: 'border-warning/40 bg-warning/8', danger: 'border-danger/40 bg-danger/8', accent: 'border-accent/40 bg-accent/8' }[tone]
  return <div className={cx('rounded-xl border px-4 py-3 text-sm', color)}>{children}</div>
}

// ---------- Avisos (toasts) ----------
type Toast = { id: number; text: string; tone: 'success' | 'danger' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3">
        {toasts.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto max-w-md rounded-lg px-4 py-2.5 text-sm shadow-lg [overflow-wrap:anywhere]', t.tone === 'success' ? 'bg-ink text-bg' : 'bg-danger text-white')}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ---------- Diálogo (nativo: foco preso, Esc fecha) ----------
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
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
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl"
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 id={titleId} className="text-base font-semibold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 text-muted hover:bg-surface-2"><IconX /></button>
          </header>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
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
    menu.current.style.top = `${r.bottom + 4}px`
    menu.current.style.left = `${Math.max(8, r.right - menu.current.offsetWidth)}px`
    menu.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }
  return (
    <>
      <button ref={btn} type="button" popoverTarget={id} aria-label={label} aria-haspopup="menu" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink">
        <IconMore />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" onToggle={place} className="fixed m-0 min-w-44 rounded-xl border border-line bg-surface p-1 text-ink shadow-xl">
        {actions.map((a, i) => (
          <button
            key={a.label}
            type="button"
            role="menuitem"
            disabled={a.disabled}
            onClick={() => { menu.current?.hidePopover(); a.onSelect() }}
            className={cx('flex w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 disabled:opacity-40', a.danger && 'text-danger', a.danger && i > 0 && 'mt-1 border-t border-line')}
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
    <button key={a.label} type="button" disabled={a.disabled} onClick={() => { onClose(); a.onSelect() }} className={cx('h-12 w-full rounded-xl text-base disabled:opacity-40', a.danger ? 'text-danger' : 'text-ink')}>
      {a.label}
    </button>
  )
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} className="m-0 mt-auto w-full max-w-none bg-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {open && (
        <div className="flex flex-col gap-2">
          <div className="rounded-2xl bg-surface p-1">
            <p className="truncate px-3 pt-2 pb-1 text-center text-xs text-muted">{title}</p>
            {safe.map(item)}
            {danger.length > 0 && <div className="mt-1 border-t border-line pt-1">{danger.map(item)}</div>}
          </div>
          <button type="button" onClick={onClose} className="h-12 w-full rounded-2xl bg-surface text-base font-semibold">Cancelar</button>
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
  <button type="button" aria-label={label} onClick={onClick} className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-accent text-accent-ink shadow-lg sm:hidden">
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
          <span className={cx('mt-auto grid size-9 place-items-center rounded-full shadow-md transition-colors', armed || busy ? 'bg-accent text-accent-ink' : 'bg-surface text-muted')}>
            {busy ? <Spinner /> : <IconArrowDown className={cx('transition-transform', armed && 'rotate-180')} />}
          </span>
        )}
      </div>
      {children}
    </>
  )
}

// ---------- Layout ----------
/** Cabeçalho de página: título + ações em cima; no celular, o que vier em `below` (busca) ganha linha própria. */
export function PageHeader({ title, description, actions, below }: { title: string; description?: ReactNode; actions?: ReactNode; below?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {below}
    </div>
  )
}

export const Card = ({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('rounded-2xl border border-line bg-surface', className)}>
    {title && (
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {actions}
      </header>
    )}
    <div className="p-4">{children}</div>
  </section>
)

export { cx, IconPlus }
