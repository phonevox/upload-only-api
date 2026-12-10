import { describe, expect, it } from 'vitest'
import { paginate } from './paging'

const rows = Array.from({ length: 53 }, (_, i) => i + 1)

describe('paginate', () => {
  it('primeira, meio e última página', () => {
    expect(paginate(rows, 1, 25)).toMatchObject({ page: 1, pages: 3, from: 1, to: 25 })
    expect(paginate(rows, 2, 25).rows[0]).toBe(26)
    expect(paginate(rows, 3, 25)).toMatchObject({ rows: [51, 52, 53], from: 51, to: 53 })
  })
  it('página fora do intervalo cai na mais próxima (ex.: apagou o último da última página)', () => {
    expect(paginate(rows, 9, 25).page).toBe(3)
    expect(paginate(rows, 0, 25).page).toBe(1)
  })
  it('lista vazia: uma página, sem faixa', () => {
    expect(paginate([], 1)).toMatchObject({ rows: [], page: 1, pages: 1, from: 0, to: 0 })
  })
})
