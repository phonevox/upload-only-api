import { describe, expect, it } from 'vitest'
import { buildCron, describeCron, parseCron } from './cron'

describe('parseCron', () => {
  it('todo dia', () => expect(parseCron('30 7 * * *')).toEqual({ kind: 'daily', time: '07:30', days: [] }))
  it('dias da semana', () => expect(parseCron('0 22 * * 1-5')).toEqual({ kind: 'weekly', time: '22:00', days: [1, 2, 3, 4, 5] }))
  it('lista de dias', () => expect(parseCron('15 3 * * 0,6')).toEqual({ kind: 'weekly', time: '03:15', days: [0, 6] }))
  it('domingo como 7', () => expect(parseCron('0 1 * * 7')).toEqual({ kind: 'weekly', time: '01:00', days: [0] }))
  it('a cada N horas', () => expect(parseCron('0 */6 * * *')).toEqual({ kind: 'hourly', every: 6, minute: 0 }))
  it('fora do simples vira null (vai pro avançado)', () => {
    for (const c of ['*/5 * * * *', '0 7 1 * *', '0 7 * 2 *', '0 7,19 * * *', 'lixo', '', '0 25 * * *']) expect(parseCron(c), c).toBeNull()
  })
})

describe('buildCron', () => {
  it('ida e volta', () => {
    for (const c of ['30 7 * * *', '0 22 * * 1-5', '15 3 * * 0,6', '0 */6 * * *']) expect(buildCron(parseCron(c)!), c).toBe(c)
  })
  it('semana sem dia nenhum vira todo dia', () => expect(buildCron({ kind: 'weekly', time: '08:00', days: [] })).toBe('0 8 * * *'))
})

describe('describeCron', () => {
  it('frases', () => {
    expect(describeCron('30 7 * * *')).toBe('todo dia às 07:30')
    expect(describeCron('0 22 * * 1-5')).toBe('seg a sex às 22:00')
    expect(describeCron('15 3 * * 0,6')).toBe('dom, sáb às 03:15')
    expect(describeCron('0 */6 * * *')).toBe('a cada 6 horas')
    expect(describeCron('0 */1 * * *')).toBe('a cada hora')
    expect(describeCron('*/5 * * * *')).toBe('*/5 * * * *')
  })
})
