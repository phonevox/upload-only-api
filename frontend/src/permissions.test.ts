import { describe, expect, it } from 'vitest'
import { PERMISSION_GROUPS, PERMISSIONS, PRESETS, presetOf, withDependencies } from './permissions'

describe('permissões no painel', () => {
  it('mesmas chaves e presets do backend', () => {
    expect(PERMISSIONS).toHaveLength(10)
    expect(PRESETS.user).toEqual(['upload'])
    expect(PRESETS.admin).not.toContain('download')
  })
  it('dependências', () => {
    expect(withDependencies(['users.edit'])).toEqual(['users.list', 'users.edit'])
    expect(withDependencies(['panel.audit'])).toEqual(['panel.view', 'panel.audit'])
  })
  it('qual atalho a lista é', () => {
    expect(presetOf(['upload'])).toBe('user')
    expect(presetOf([...PRESETS.admin].reverse())).toBe('admin')
    expect(presetOf(['upload', 'panel.view'])).toBeNull()
  })
  it('três grupos, download marcado como em breve', () => {
    expect(PERMISSION_GROUPS.map((g) => g.title)).toEqual(['API', 'Painel', 'Usuários'])
    expect(PERMISSION_GROUPS.flatMap((g) => g.items).find((i) => i.key === 'download')?.soon).toBe(true)
    expect(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key)).sort()).toEqual([...PERMISSIONS].sort())
  })
})
