import { describe, expect, it } from 'vitest'
import { pageTitle } from './pageTitle'

describe('pageTitle', () => {
  it('uma página por rota, sempre terminando em "· uoe"', () => {
    expect(pageTitle([])).toBe('index · uoe')
    expect(pageTitle(['rotator'])).toBe('rotator · uoe')
    expect(pageTitle(['runs', '12'])).toBe('execução 12 · uoe')
    expect(pageTitle(['audit'])).toBe('auditoria · uoe')
    expect(pageTitle(['about'])).toBe('sobre · uoe')
  })
  it('seções viram o nome da seção, com a página junto (em português na aba)', () => {
    expect(pageTitle(['accounts'])).toBe('contas · uoe')
    expect(pageTitle(['accounts', 'centrals'])).toBe('centrais · contas · uoe')
    expect(pageTitle(['settings', 'appearance'])).toBe('aparência · config · uoe')
    expect(pageTitle(['settings', 'retention'])).toBe('retenção · config · uoe')
  })
  it('rota desconhecida e login', () => {
    expect(pageTitle(['nada'])).toBe('não encontrada · uoe')
    expect(pageTitle(null)).toBe('entrar · uoe')
  })
})
