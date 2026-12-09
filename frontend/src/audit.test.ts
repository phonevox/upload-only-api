import { describe, expect, it } from 'vitest'
import { actionLabel } from './audit'

describe('actionLabel', () => {
  it('traduz as ações conhecidas', () => {
    expect(actionLabel('service.token')).toBe('gerou token novo')
    expect(actionLabel('auth.login')).toBe('entrou no painel')
    expect(actionLabel('upload')).toBe('enviou arquivo')
  })
  it('ação desconhecida aparece como veio', () => expect(actionLabel('algo.novo')).toBe('algo.novo'))
})
