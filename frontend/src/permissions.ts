// Espelho de backend/src/services/v1/permissions (o backend é quem decide; aqui é só para o formulário e as abas).
import type { User } from './api'

export const PERMISSIONS = [
  'upload', 'download',
  'panel.view', 'panel.audit', 'panel.operate', 'panel.configure',
  'users.list', 'users.create', 'users.edit', 'users.delete',
] as const
export type Permission = (typeof PERMISSIONS)[number]

export const PRESETS: Record<'user' | 'admin', Permission[]> = {
  user: ['upload'],
  admin: PERMISSIONS.filter((p) => p !== 'download'),
}

/** Quem tem a da esquerda precisa da da direita. */
export const DEPENDS_ON: Partial<Record<Permission, Permission>> = {
  'panel.audit': 'panel.view',
  'panel.operate': 'panel.view',
  'panel.configure': 'panel.view',
  'users.create': 'users.list',
  'users.edit': 'users.list',
  'users.delete': 'users.list',
}

export function withDependencies(list: readonly string[]): Permission[] {
  const set = new Set(list.filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p)))
  for (const p of [...set]) { const d = DEPENDS_ON[p]; if (d) set.add(d) }
  return PERMISSIONS.filter((p) => set.has(p))
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Qual atalho a lista é, ou null (personalizado). */
export function presetOf(list: readonly string[]): 'user' | 'admin' | null {
  const full = withDependencies(list)
  if (sameSet(full, PRESETS.user)) return 'user'
  if (sameSet(full, PRESETS.admin)) return 'admin'
  return null
}

export const PERMISSION_GROUPS: { title: string; items: { key: Permission; label: string; hint?: string; soon?: boolean }[] }[] = [
  { title: 'API', items: [
    { key: 'upload', label: 'Enviar' },
    { key: 'download', label: 'Baixar (em breve)', soon: true },
  ] },
  { title: 'Painel', items: [
    { key: 'panel.view', label: 'Ver' },
    { key: 'panel.audit', label: 'Auditoria' },
    { key: 'panel.operate', label: 'Operar', hint: 'Rodar o rotator e mexer nas centrais.' },
    { key: 'panel.configure', label: 'Configurar', hint: 'Mudar a retenção.' },
  ] },
  { title: 'Usuários', items: [
    { key: 'users.list', label: 'Listar' },
    { key: 'users.create', label: 'Criar' },
    { key: 'users.edit', label: 'Editar' },
    { key: 'users.delete', label: 'Apagar' },
  ] },
]

/** A pessoa logada tem a permissão? */
export const can = (u: Pick<User, 'permissions'> | null | undefined, key: Permission) => !!u?.permissions?.includes(key)

type Actor = { permissions: readonly string[] } | null | undefined
const owns = (me: Actor, list: readonly string[]) => list.every((p) => me?.permissions.includes(p))

/** Atalhos que o ator pode oferecer: só os que ele tem por inteiro (o backend recusa o resto). */
export const choicesFor = (me: Actor) => (['user', 'admin'] as const).filter((c) => owns(me, PRESETS[c]))

/** Caixas de uma pessoa nova: o preset de usuário, sem o que o ator não tem. */
export const defaultPermissions = (me: Actor): Permission[] => PRESETS.user.filter((p) => me?.permissions.includes(p))
