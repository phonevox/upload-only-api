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
  it('update é parcial e estrito', () => {
    expect(updateServiceAccountSchema.safeParse({ description: null }).success).toBe(true);
    expect(updateServiceAccountSchema.safeParse({ name: 'novo' }).success).toBe(false);
  });
});
