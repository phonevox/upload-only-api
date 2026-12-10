import { describe, expect, it } from 'vitest'
import { actionLabel } from './audit'

describe('actionLabel', () => {
  it('traduz as ações conhecidas', () => {
    expect(actionLabel('service.token')).toBe('gerou token novo')
    expect(actionLabel('auth.login')).toBe('login')
    expect(actionLabel('upload')).toBe('upload')
  })
  it('ação desconhecida aparece como veio', () => expect(actionLabel('algo.novo')).toBe('algo.novo'))
})

import { splitDetails, formatValue } from './audit'

describe('splitDetails', () => {
  it('separa mudanças (de → para) do resto, com nomes amigáveis', () => {
    const { changes, rest } = splitDetails({
      changes: { description: { from: 'test', to: null }, password: 'alterada', rotatePeriodDays: { from: 30, to: 37 } },
      reason: 'x',
      nested: { a: 1, b: [1, 2] },
    })
    expect(changes).toEqual([
      { field: 'descrição', from: 'test', to: null },
      { field: 'senha', note: 'alterada' },
      { field: 'dias de retenção', from: 30, to: 37 },
    ])
    expect(rest).toEqual([
      { key: 'motivo', value: 'x' },
      { key: 'nested.a', value: 1 },
      { key: 'nested.b', value: [1, 2] },
    ])
  })
  it('sem detalhes, listas vazias', () => expect(splitDetails(null)).toEqual({ changes: [], rest: [] }))
})

describe('formatValue', () => {
  it('vazio, booleano, lista e texto', () => {
    expect(formatValue(null)).toBe('(vazio)')
    expect(formatValue('')).toBe('(vazio)')
    expect(formatValue(true)).toBe('sim')
    expect(formatValue([1, 2])).toBe('1, 2')
    expect(formatValue(5)).toBe('5')
  })
})

import { actionTone } from './audit'

describe('actionTone', () => {
  it('só o que apaga ou tira acesso tem cor; o resto é texto simples', () => {
    for (const a of ['user.delete', 'service.delete', 'service.revoke', 'user.disable', 'service.key.revoke', 'service.key.delete'])
      expect(actionTone(a), a).toBe('danger')
    for (const a of ['user.create', 'service.restore', 'service.update', 'upload', 'auth.login', 'auth.session_expired', 'user.enable'])
      expect(actionTone(a), a).toBe('neutral')
  })
})
