import { describe, expect, it } from 'vitest'
import { fromLegacy } from './router'

describe('fromLegacy (endereços antigos com # em português)', () => {
  it('páginas', () => {
    expect(fromLegacy('/')).toBe('/')
    expect(fromLegacy('/rotator')).toBe('/rotator')
    expect(fromLegacy('/runs/12')).toBe('/runs/12')
    expect(fromLegacy('/auditoria')).toBe('/audit')
    expect(fromLegacy('/sobre')).toBe('/about')
  })
  it('seções', () => {
    expect(fromLegacy('/contas')).toBe('/accounts')
    expect(fromLegacy('/contas/usuarios')).toBe('/accounts/users')
    expect(fromLegacy('/contas/centrais')).toBe('/accounts/centrals')
    expect(fromLegacy('/contas/chaves')).toBe('/accounts/keys')
    expect(fromLegacy('/config/retencao')).toBe('/settings/retention')
    expect(fromLegacy('/config/alertas')).toBe('/settings/alerts')
    expect(fromLegacy('/config/aparencia')).toBe('/settings/appearance')
  })
  it('atalhos ainda mais antigos', () => {
    expect(fromLegacy('/users')).toBe('/accounts/users')
    expect(fromLegacy('/centrais')).toBe('/accounts/centrals')
    expect(fromLegacy('/aparencia')).toBe('/settings/appearance')
  })
  it('caminho desconhecido passa como está', () => {
    expect(fromLegacy('/xyz')).toBe('/xyz')
  })
})
