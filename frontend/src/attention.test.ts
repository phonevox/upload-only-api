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
    expect(a.map((x) => x.path)).toEqual(['/rotator', '/config/retencao', '/runs/r1'])
    expect(a[2].text).toContain('2 falhas')
  })
  it('última execução falhou', () => {
    expect(attention({ workers: [worker], running: null, queued: [], lastRun: run({ status: 'failed' }) }, cfg())[0].text).toBe('A última execução falhou.')
  })
  it('sem config carregada ainda: não acusa falta de pasta', () => {
    expect(attention({ workers: [worker], running: null, queued: [], lastRun: null }, undefined)).toEqual([])
  })
})
