import { describe, expect, it } from 'vitest';
import { createServiceAccountSchema, updateServiceAccountSchema } from './service-account.schema.js';

describe('schemas de conta de serviço', () => {
  it('aceita nome e pasta válidos', () => {
    expect(createServiceAccountSchema.safeParse({ name: '123-456-acme', root_path: 'clientes/123-456-acme' }).success).toBe(true);
    expect(createServiceAccountSchema.safeParse({ name: 'acme', root_path: '/x', description: 'central sp' }).success).toBe(true);
  });
  it('recusa nome com maiúscula ou espaço, pasta vazia e campo extra', () => {
    for (const body of [
      { name: 'Acme', root_path: 'x' },
      { name: 'ac me', root_path: 'x' },
      { name: 'acme', root_path: '' },
      { name: 'acme', root_path: 'x', role: 'admin' },
    ]) expect(createServiceAccountSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
  });
  it('pasta segue a mesma regra do root_path de usuário', () => {
    for (const root_path of ["clientes/1-2-d'avila", 'clientes/a b', 'clientes/ávila', 'a\\b'])
      expect(createServiceAccountSchema.safeParse({ name: 'acme', root_path }).success, root_path).toBe(false);
    expect(createServiceAccountSchema.safeParse({ name: 'acme', root_path: '123/backups' }).success).toBe(true);
  });
  it('update é parcial e estrito', () => {
    expect(updateServiceAccountSchema.safeParse({ description: null }).success).toBe(true);
    expect(updateServiceAccountSchema.safeParse({ name: 'novo' }).success).toBe(false);
  });
});

import { createProvisioningKeySchema, updateProvisioningKeySchema } from './provisioning.schema.js';

describe('nenhum token em texto livre', () => {
  const svc = 'uoe_svc_PZgiClv2gL6xi-hqm9644RNH2pHKYlzuQQFRGNQzL-s';
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VybmFtZSI6ImFuYSJ9.c2lnbmF0dXJlLWZha2UtMTIz';
  const texts = [svc, `convertida // ${svc}`, 'chave uoe_prv_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', `token antigo ${jwt}`, 'uoe_ses_' + 'B'.repeat(43)];
  it('recusa token na descrição e no nome de exibição da central', () => {
    for (const t of texts) {
      expect(createServiceAccountSchema.safeParse({ name: 'acme', root_path: 'x', description: t }).success, t).toBe(false);
      expect(updateServiceAccountSchema.safeParse({ description: t }).success, t).toBe(false);
      expect(updateServiceAccountSchema.safeParse({ displayName: t }).success, t).toBe(false);
    }
  });
  it('recusa token na descrição da chave de provisionamento', () => {
    for (const t of texts) {
      expect(createProvisioningKeySchema.safeParse({ name: 'tecnicos', description: t }).success, t).toBe(false);
      expect(updateProvisioningKeySchema.safeParse({ description: t }).success, t).toBe(false);
    }
  });
  it('texto comum continua valendo, inclusive falar de token', () => {
    for (const t of ['central da matriz, Issabel', 'token trocado em 09/12', 'uoe_svc_ curto', 'eyJ sem ponto'])
      expect(updateServiceAccountSchema.safeParse({ description: t }).success, t).toBe(true);
  });
});
