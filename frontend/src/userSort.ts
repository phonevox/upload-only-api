import type { User } from './api'

export type UserSortKey = 'name' | 'status' | 'level' | 'path'
export type SortDir = 'asc' | 'desc'
type Sortable = Pick<User, 'username' | 'role' | 'permissions' | 'root_path' | 'disabledAt'>

// superadmin acima de qualquer contagem; o resto pela quantidade de permissões
const level = (u: Sortable) => (u.role === 'superadmin' ? 1000 : u.permissions.length)
const byName = (a: Sortable, b: Sortable) => a.username.localeCompare(b.username)

/** Ordena uma cópia. Status (inativa = maior), nível e pasta desempatam pelo nome; quem não tem pasta fica no fim. */
export function sortUsers<T extends Sortable>(list: T[], key: UserSortKey, dir: SortDir): T[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => {
    if (key === 'name') return sign * byName(a, b)
    if (key === 'status') return sign * (Number(!!a.disabledAt) - Number(!!b.disabledAt)) || byName(a, b)
    if (key === 'level') return sign * (level(a) - level(b)) || byName(a, b)
    if (!a.root_path !== !b.root_path) return a.root_path ? -1 : 1
    return sign * (a.root_path ?? '').localeCompare(b.root_path ?? '') || byName(a, b)
  })
}

export type Level = 'user' | 'admin' | 'superadmin' | 'custom'
/** O nível que a lista mostra no selo: personalizado vence o papel. */
export const levelOf = (u: Pick<User, 'role' | 'custom'>): Level => (u.custom ? 'custom' : u.role)
