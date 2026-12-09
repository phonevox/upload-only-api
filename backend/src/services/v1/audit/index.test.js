import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../prisma/client.js', () => ({
  prisma: { auditEvent: { create: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() } },
}));

import { prisma } from '../../../prisma/client.js';
import { audit, listAudit, purgeAudit, AUDIT_RETENTION_DAYS } from './index.js';

beforeEach(() => vi.clearAllMocks());

describe('audit', () => {
  it('grava o evento com data', async () => {
    prisma.auditEvent.create.mockResolvedValue({});
    await audit({ actorType: 'user', actor: 'boss', action: 'user.create', target: 'joe', ok: true });
    const { data } = prisma.auditEvent.create.mock.calls[0][0];
    expect(data).toMatchObject({ actorType: 'user', actor: 'boss', action: 'user.create', target: 'joe', ok: true });
    expect(data.at).toBeInstanceOf(Date);
  });

  it('tira segredos dos detalhes, inclusive aninhados', async () => {
    prisma.auditEvent.create.mockResolvedValue({});
    await audit({ actorType: 'user', actor: 'a', action: 'x', ok: true, details: { password: 'p', token: 't', ok: 1, nested: { tokenHash: 'h', authorization: 'Bearer x', keep: 2 } } });
    expect(prisma.auditEvent.create.mock.calls[0][0].data.details).toEqual({ ok: 1, nested: { keep: 2 } });
  });

  it('nunca rejeita quando o banco falha', async () => {
    prisma.auditEvent.create.mockRejectedValue(new Error('db down'));
    await expect(audit({ actorType: 'system', actor: 'system', action: 'x', ok: true })).resolves.toBeUndefined();
  });
});

describe('listAudit', () => {
  it('monta o filtro e o cursor', async () => {
    prisma.auditEvent.findMany.mockResolvedValue([{ id: 9 }, { id: 8 }, { id: 7 }]);
    const res = await listAudit({ category: 'services', actor: 'bo', ok: false, from: '2026-12-01T00:00:00Z', to: '2026-12-09T00:00:00Z', limit: 2, cursor: 10 });
    const arg = prisma.auditEvent.findMany.mock.calls[0][0];
    expect(arg.where).toMatchObject({
      action: { startsWith: 'service.' },
      actor: { contains: 'bo', mode: 'insensitive' },
      ok: false,
      id: { lt: 10 },
    });
    expect(arg.where.at.gte).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(arg.where.at.lte).toEqual(new Date('2026-12-09T00:00:00Z'));
    expect(arg.orderBy).toEqual({ id: 'desc' });
    expect(arg.take).toBe(3);
    expect(res).toEqual({ data: [{ id: 9 }, { id: 8 }], nextCursor: 8 });
  });

  it('sem página seguinte, nextCursor é null', async () => {
    prisma.auditEvent.findMany.mockResolvedValue([{ id: 1 }]);
    expect((await listAudit({ limit: 50 })).nextCursor).toBeNull();
  });
});

describe('purgeAudit', () => {
  it('apaga o que tem mais de 180 dias', async () => {
    prisma.auditEvent.deleteMany.mockResolvedValue({ count: 3 });
    const now = new Date('2026-12-09T00:00:00Z');
    expect(AUDIT_RETENTION_DAYS).toBe(180);
    expect(await purgeAudit(now)).toBe(3);
    const cut = prisma.auditEvent.deleteMany.mock.calls[0][0].where.at.lt;
    expect(now - cut).toBe(180 * 86_400_000);
  });
});
