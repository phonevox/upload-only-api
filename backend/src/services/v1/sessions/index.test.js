import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] }));
vi.mock('../../../prisma/client.js', () => ({
  prisma: {
    panelSession: {
      create: vi.fn(async ({ data }) => { const r = { id: db.rows.length + 1, ...data }; db.rows.push(r); return r; }),
      findUnique: vi.fn(async ({ where }) => db.rows.find((r) => r.tokenHash === where.tokenHash) ?? null),
      update: vi.fn(async ({ where, data }) => Object.assign(db.rows.find((r) => r.id === where.id), data)),
      delete: vi.fn(async ({ where }) => { db.rows = db.rows.filter((r) => r.id !== where.id); }),
      deleteMany: vi.fn(async ({ where }) => { const before = db.rows.length; db.rows = db.rows.filter((r) => !(r.tokenHash === where.tokenHash)); return { count: before - db.rows.length }; }),
    },
  },
}));

import { createSession, resolveSession, endSession, isSessionToken, SESSION_IDLE_MS, SESSION_MAX_MS } from './index.js';

const T0 = new Date('2026-12-09T10:00:00Z');
const later = (ms) => new Date(T0.getTime() + ms);
beforeEach(() => { db.rows = []; });

describe('sessões do painel', () => {
  it('12h sem uso e 7 dias no máximo', () => {
    expect(SESSION_IDLE_MS).toBe(12 * 3600_000);
    expect(SESSION_MAX_MS).toBe(7 * 86_400_000);
  });

  it('cria com prefixo, guarda só o hash e resolve', async () => {
    const { token } = await createSession(7, T0);
    expect(isSessionToken(token)).toBe(true);
    expect(JSON.stringify(db.rows)).not.toContain(token);
    expect(await resolveSession(token, later(60_000))).toMatchObject({ status: 'ok', userId: 7 });
  });

  it('uso renova: 11h, depois mais 11h, ainda vale', async () => {
    const { token } = await createSession(7, T0);
    expect((await resolveSession(token, later(11 * 3600_000))).status).toBe('ok');
    expect((await resolveSession(token, later(22 * 3600_000))).status).toBe('ok');
  });

  it('12h parado expira e apaga a sessão', async () => {
    const { token } = await createSession(7, T0);
    expect(await resolveSession(token, later(SESSION_IDLE_MS + 1))).toMatchObject({ status: 'expired', userId: 7 });
    expect(db.rows).toHaveLength(0);
  });

  it('passa de 7 dias mesmo com uso', async () => {
    const { token } = await createSession(7, T0);
    for (let h = 10; h < 7 * 24; h += 10) await resolveSession(token, later(h * 3600_000));
    expect((await resolveSession(token, later(SESSION_MAX_MS + 1))).status).toBe('expired');
  });

  it('token desconhecido é unknown; endSession apaga', async () => {
    expect((await resolveSession('uoe_ses_' + 'a'.repeat(43), T0)).status).toBe('unknown');
    const { token } = await createSession(7, T0);
    await endSession(token);
    expect((await resolveSession(token, T0)).status).toBe('unknown');
  });
});
