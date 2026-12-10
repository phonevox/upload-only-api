import { describe, expect, it } from 'vitest'
import { nextSort, sortRows } from './sorting'

const rows = [
  { name: 'bia', at: '2026-12-09T10:00:00Z', n: 3 },
  { name: 'ana', at: null, n: 10 },
  { name: 'Caio', at: '2026-12-10T10:00:00Z', n: 3 },
]
const names = (xs: { name: string }[]) => xs.map((x) => x.name)

describe('sortRows', () => {
  it('texto sem diferenciar maiúscula, nos dois sentidos', () => {
    expect(names(sortRows(rows, (r) => r.name, 'asc'))).toEqual(['ana', 'bia', 'Caio'])
    expect(names(sortRows(rows, (r) => r.name, 'desc'))).toEqual(['Caio', 'bia', 'ana'])
  })
  it('data: vazio conta como o menor (nunca enviou vem primeiro no crescente)', () => {
    const at = (r: (typeof rows)[number]) => (r.at ? Date.parse(r.at) : null)
    expect(names(sortRows(rows, at, 'asc'))).toEqual(['ana', 'bia', 'Caio'])
    expect(names(sortRows(rows, at, 'desc'))).toEqual(['Caio', 'bia', 'ana'])
  })
  it('empate desempata pelo critério extra, sempre crescente', () => {
    expect(names(sortRows(rows, (r) => r.n, 'desc', (r) => r.name))).toEqual(['ana', 'bia', 'Caio'])
  })
  it('não muda a lista original', () => {
    const copy = [...rows]
    sortRows(rows, (r) => r.name, 'desc')
    expect(rows).toEqual(copy)
  })
})

describe('nextSort', () => {
  it('mesma coluna inverte; coluna nova começa no sentido dela', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name', 'asc')).toEqual({ key: 'name', dir: 'desc' })
    expect(nextSort({ key: 'name', dir: 'asc' }, 'at', 'desc')).toEqual({ key: 'at', dir: 'desc' })
  })
})
