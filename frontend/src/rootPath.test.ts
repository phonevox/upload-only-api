import { describe, expect, it } from 'vitest'
import { conventionRootPath } from './rootPath'

describe('conventionRootPath', () => {
  it('monta clientes/<cliente>-<contrato>-<empresa> como o pvx', () => {
    expect(conventionRootPath('123', '456', 'Acme Telecom')).toBe('clientes/123-456-acme-telecom')
    expect(conventionRootPath(' 1 ', '2', ' acme ')).toBe('clientes/1-2-acme')
  })
  it('null se faltar algum campo', () => {
    expect(conventionRootPath('123', '', 'acme')).toBeNull()
    expect(conventionRootPath('123', '456', '  ')).toBeNull()
  })
})
