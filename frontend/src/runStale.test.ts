import { describe, expect, it } from 'vitest'
import { workerSilent } from './runStale'

const now = new Date('2026-12-09T20:00:00Z')
describe('workerSilent', () => {
  it('rodando e sem sinal há mais de 30s', () => {
    expect(workerSilent({ status: 'running', heartbeatAt: '2026-12-09T19:59:20Z' }, now)).toBe(true)
  })
  it('sinal recente, ou não está rodando: não avisa', () => {
    expect(workerSilent({ status: 'running', heartbeatAt: '2026-12-09T19:59:50Z' }, now)).toBe(false)
    expect(workerSilent({ status: 'completed', heartbeatAt: '2026-12-09T19:00:00Z' }, now)).toBe(false)
    expect(workerSilent({ status: 'running', heartbeatAt: null }, now)).toBe(false)
  })
})
