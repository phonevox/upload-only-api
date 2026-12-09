import { describe, expect, it } from 'vitest';
import { generateServiceToken, hashServiceToken, isServiceToken, SERVICE_TOKEN_PREFIX } from './token.js';

describe('token de conta de serviço', () => {
  it('gera token no formato, com hash e prefixo coerentes', () => {
    const { token, hash, prefix } = generateServiceToken();
    expect(token.startsWith(SERVICE_TOKEN_PREFIX)).toBe(true);
    expect(isServiceToken(token)).toBe(true);
    expect(hash).toBe(hashServiceToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(prefix).toBe(token.slice(8, 16));
  });
  it('dois tokens nunca são iguais', () => {
    expect(generateServiceToken().token).not.toBe(generateServiceToken().token);
  });
  it('recusa formatos quebrados e JWT', () => {
    for (const t of ['uoe_svc_', 'uoe_svc_abc', 'uoe_svc_ ' + 'a'.repeat(42), 'eyJhbGciOiJIUzI1NiJ9.e30.x', '', undefined]) {
      expect(isServiceToken(t), String(t)).toBe(false);
    }
  });
});
