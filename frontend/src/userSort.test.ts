import { describe, expect, it } from 'vitest'
import { sortUsers } from './userSort'

const u = (username: string, role: string, permissions: string[], root_path: string | null = null) => ({ username, role, permissions, root_path }) as never

const list = [
  u('bia', 'user', ['upload'], 'clientes/b'),
  u('root', 'superadmin', ['upload', 'panel.view', 'users.list'], null),
  u('ana', 'admin', ['upload', 'panel.view', 'users.list', 'users.create'], 'clientes/z'),
  u('caio', 'user', ['upload', 'panel.view'], 'clientes/a'),
]
const names = (xs: never[]) => (xs as { username: string }[]).map((x) => x.username)

describe('sortUsers', () => {
  it('por nome, nos dois sentidos', () => {
    expect(names(sortUsers(list, 'name', 'asc'))).toEqual(['ana', 'bia', 'caio', 'root'])
    expect(names(sortUsers(list, 'name', 'desc'))).toEqual(['root', 'caio', 'bia', 'ana'])
  })
  it('por nível: superadmin no topo, depois quem tem mais permissões; nome desempata', () => {
    expect(names(sortUsers(list, 'level', 'desc'))).toEqual(['root', 'ana', 'caio', 'bia'])
    expect(names(sortUsers(list, 'level', 'asc'))).toEqual(['bia', 'caio', 'ana', 'root'])
  })
  it('por pasta: sem pasta vai para o fim', () => {
    expect(names(sortUsers(list, 'path', 'asc'))).toEqual(['caio', 'bia', 'ana', 'root'])
  })
  it('por status: inativas primeiro no decrescente; nome desempata', () => {
    const l = [...list, { username: 'dani', role: 'user', permissions: [], root_path: null, disabledAt: '2026-12-01T00:00:00Z' } as never]
    expect(names(sortUsers(l, 'status', 'desc'))).toEqual(['dani', 'ana', 'bia', 'caio', 'root'])
  })
  it('não muda a lista original', () => {
    const before = names(list)
    sortUsers(list, 'level', 'desc')
    expect(names(list)).toEqual(before)
  })
})

import { levelOf } from './userSort'

describe('levelOf (filtro de nível)', () => {
  it('personalizado vence o papel; senão vale o papel', () => {
    expect(levelOf({ role: 'user', custom: false } as never)).toBe('user')
    expect(levelOf({ role: 'admin', custom: false } as never)).toBe('admin')
    expect(levelOf({ role: 'superadmin', custom: false } as never)).toBe('superadmin')
    expect(levelOf({ role: 'user', custom: true } as never)).toBe('custom')
  })
})
