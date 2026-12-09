import { describe, it, expect } from 'vitest';
import { PERMISSIONS, PRESETS, withDependencies, effectivePermissions, isCustom, storedPermissions, canManage, exceedsOwn } from './index.js';

const ADMIN = PERMISSIONS.filter((p) => p !== 'download');
const admin = { role: 'admin', permissions: null };
const superadmin = { role: 'superadmin', permissions: null };

describe('permissões', () => {
  it('as 10 chaves, na ordem da tabela', () => {
    expect(PERMISSIONS).toEqual(['upload', 'download', 'panel.view', 'panel.audit', 'panel.operate', 'panel.configure', 'users.list', 'users.create', 'users.edit', 'users.delete']);
    expect(PRESETS).toEqual({ user: ['upload'], admin: ADMIN });
  });

  it('efetivas', () => {
    expect(effectivePermissions({ role: 'user', permissions: null })).toEqual(['upload']);
    expect(effectivePermissions(admin)).toEqual(ADMIN);
    expect(effectivePermissions({ role: 'superadmin', permissions: [] })).toEqual(PERMISSIONS);
    expect(effectivePermissions({ role: 'user', permissions: [] })).toEqual([]);
    expect(effectivePermissions({ role: 'user', permissions: ['panel.operate', 'xpto'] })).toEqual(['panel.view', 'panel.operate']);
    expect(effectivePermissions({ role: 'xpto', permissions: null })).toEqual([]);
  });

  it('dependências', () => {
    expect(withDependencies(['users.delete'])).toEqual(['users.list', 'users.delete']);
    expect(withDependencies(['panel.audit'])).toEqual(['panel.view', 'panel.audit']);
    expect(withDependencies(['upload', 'upload', 'nope'])).toEqual(['upload']);
  });

  it('guardar: igual ao preset vira null', () => {
    expect(storedPermissions(['upload'], 'user')).toBeNull();
    expect(storedPermissions([...ADMIN].reverse(), 'admin')).toBeNull();
    expect(storedPermissions(['panel.view'], 'user')).toEqual(['panel.view']);
    expect(storedPermissions([], 'user')).toEqual([]);
  });

  it('personalizado', () => {
    expect(isCustom(admin)).toBe(false);
    expect(isCustom({ role: 'user', permissions: ['upload'] })).toBe(false);
    expect(isCustom({ role: 'user', permissions: ['upload', 'panel.view'] })).toBe(true);
  });

  it('quem mexe em quem', () => {
    expect(canManage(admin, { role: 'admin', permissions: null })).toBe(true);
    expect(canManage(admin, { role: 'user', permissions: ['download'] })).toBe(false);
    expect(canManage(admin, superadmin)).toBe(false);
    expect(canManage(superadmin, superadmin)).toBe(true);
  });

  it('o que passa do próprio', () => {
    expect(exceedsOwn(admin, ['download', 'upload'])).toEqual(['download']);
    expect(exceedsOwn({ role: 'user', permissions: ['users.create', 'users.list'] }, ['users.delete'])).toEqual(['users.delete']);
  });
});
