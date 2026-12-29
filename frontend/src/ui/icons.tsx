// Ícones inline (stroke = currentColor). Decorativos: sempre aria-hidden; o nome acessível fica no controle.
import type { SVGProps } from 'react'

const base = (d: React.ReactNode) => (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {d}
  </svg>
)

export const IconPlus = base(<path d="M12 5v14M5 12h14" />)
export const IconMore = base(<><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>)
export const IconRefresh = base(<><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>)
export const IconArrowDown = base(<path d="M12 5v14M6 13l6 6 6-6" />)
export const IconPlay = base(<path d="M7 5l12 7-12 7z" />)
export const IconLogout = base(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>)
export const IconTrash = base(<><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></>)
export const IconX = base(<path d="M18 6 6 18M6 6l12 12" />)
export const IconInbox = base(<><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7z" /></>)
export const IconAlert = base(<><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></>)
export const IconChevronLeft = base(<path d="m15 18-6-6 6-6" />)
export const IconMail = base(<><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" /></>)
export const IconFolder = base(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />)
export const IconShield = base(<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />)
/** Escudo do Aegis (o favicon dele), numa cor só para acompanhar o tema; o triângulo é vazado. */
export const IconAegis = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="8 4 32 40" width="13" height="16" fill="currentColor" fillRule="evenodd" aria-hidden="true" {...p}>
    <path d="M24 4 40 10v12c0 10-7 18-16 22C15 40 8 32 8 22V10ZM24 11 34 32H14Z" />
  </svg>
)
