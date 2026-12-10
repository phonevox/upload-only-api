import { describe, expect, it } from 'vitest'
import { pageTitle } from './pageTitle'

describe('pageTitle', () => {
  it('uma página por rota, sempre terminando em "· uoe"', () => {
    expect(pageTitle([])).toBe('index · uoe')
    expect(pageTitle(['rotator'])).toBe('rotator · uoe')
    expect(pageTitle(['runs', '12'])).toBe('execução 12 · uoe')
    expect(pageTitle(['auditoria'])).toBe('auditoria · uoe')
    expect(pageTitle(['sobre'])).toBe('sobre · uoe')
  })
  it('seções viram o nome da seção, com a página junto', () => {
    expect(pageTitle(['contas'])).toBe('contas · uoe')
    expect(pageTitle(['contas', 'centrais'])).toBe('centrais · contas · uoe')
    expect(pageTitle(['config', 'aparencia'])).toBe('aparência · config · uoe')
    expect(pageTitle(['config', 'retencao'])).toBe('retenção · config · uoe')
  })
  it('endereços antigos e rota desconhecida', () => {
    expect(pageTitle(['users'])).toBe('usuários · contas · uoe')
    expect(pageTitle(['centrais'])).toBe('centrais · contas · uoe')
    expect(pageTitle(['aparencia'])).toBe('aparência · config · uoe')
    expect(pageTitle(['nada'])).toBe('não encontrada · uoe')
  })
  it('login', () => {
    expect(pageTitle(null)).toBe('entrar · uoe')
  })
})
