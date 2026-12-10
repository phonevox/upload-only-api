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
  const initial = { key: 'name', dir: 'asc' } as const
  it('coluna nova começa no sentido dela; 2º clique inverte; 3º volta ao padrão', () => {
    const c1 = nextSort(initial, 'at', 'desc', initial)
    const c2 = nextSort(c1, 'at', 'desc', initial)
    expect([c1, c2, nextSort(c2, 'at', 'desc', initial)]).toEqual([{ key: 'at', dir: 'desc' }, { key: 'at', dir: 'asc' }, initial])
  })
  it('coluna padrão só alterna', () => {
    const c1 = nextSort(initial, 'name', 'asc', initial)
    expect([c1, nextSort(c1, 'name', 'asc', initial)]).toEqual([{ key: 'name', dir: 'desc' }, initial])
  })
})
