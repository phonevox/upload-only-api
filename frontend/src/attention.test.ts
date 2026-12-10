import { describe, expect, it } from 'vitest'
import { attention } from './attention'

const worker = { id: 'w', masterDryRun: false } as never
const run = (o: object) => ({ id: 'r1', status: 'completed', failureCount: 0, ...o }) as never
const cfg = (o: object = {}) => ({ clientsFolderId: 'abc', manualRotate: [], ...o }) as never

describe('attention', () => {
  it('tudo certo: nada a avisar', () => {
    expect(attention({ workers: [worker], running: null, queued: [], lastRun: run({}) }, cfg())).toEqual([])
  })
  it('sem worker, sem pasta e última execução com falhas', () => {
    const a = attention({ workers: [], running: null, queued: [], lastRun: run({ failureCount: 2 }) }, cfg({ clientsFolderId: null }))
    expect(a.map((x) => x.path)).toEqual(['/rotator', '/settings/retention', '/runs/r1'])
    expect(a[2].text).toContain('2 falhas')
  })
  it('última execução falhou', () => {
    expect(attention({ workers: [worker], running: null, queued: [], lastRun: run({ status: 'failed' }) }, cfg())[0].text).toBe('A última execução falhou.')
  })
  it('sem config carregada ainda: não acusa falta de pasta', () => {
    expect(attention({ workers: [worker], running: null, queued: [], lastRun: null }, undefined)).toEqual([])
  })
})

describe('attention com alertas das centrais', () => {
  const ok = { workers: [worker], running: null, queued: [], lastRun: null } as never
  it('sem backup e mais de um IP viram avisos para a lista de centrais', () => {
    const alerts = { stale: [{ name: 'a' }, { name: 'b' }], multiIp: [{ name: 'c', ips: ['1.1.1.1', '2.2.2.2'] }], staleHours: 48, ipWindowDays: 7 } as never
    const a = attention(ok, cfg(), alerts)
    expect(a.map((x) => x.text)).toEqual([
      '2 centrais estão sem backup há mais de 48 h.',
      '1 central enviou de mais de um IP nos últimos 7 dias.',
    ])
    expect(a.every((x) => x.path === '/accounts/centrals')).toBe(true)
  })
  it('sem alerta, nada muda', () => {
    expect(attention(ok, cfg(), { stale: [], multiIp: [], staleHours: 48, ipWindowDays: 7 } as never)).toEqual([])
  })
})
