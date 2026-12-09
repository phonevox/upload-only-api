/**
 * Integração com Postgres real: concorrência entre workers.
 * Roda só com TEST_DATABASE_URL (banco descartável; as tabelas do rotator são APAGADAS):
 *   TEST_DATABASE_URL=postgresql://... pnpm test
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('store (Postgres)', () => {
  let prisma, store, createWorker;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ prisma } = await import('../../../prisma/client.js'));
    ({ store } = await import('./store.js'));
    ({ createWorker } = await import('./worker.js'));
  });
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE "RotatorRun", "RotatorLock", "RotatorWorker", "RotatorConfig"');
  });
  afterAll(async () => prisma?.$disconnect());

  const now = () => new Date();
  const cutoff = () => new Date(Date.now() - 120_000);

  it('cron duplicado no mesmo minuto: só o primeiro entra', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => store.enqueue({ id: 'cron-x', source: 'cron', requestedDryRun: false })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('10 disputas simultâneas pela trava: exatamente 1 vence', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => store.acquireLock(`r${i}`, now(), cutoff())));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('trava com heartbeat velho pode ser tomada; nova não', async () => {
    expect(await store.acquireLock('a', new Date(Date.now() - 300_000), cutoff())).toBe(true);
    expect(await store.acquireLock('b', now(), cutoff())).toBe(true);
    expect(await store.acquireLock('c', now(), cutoff())).toBe(false);
  });

  it('finishRun não sobrescreve execução já interrupted', async () => {
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    await store.claimRun('r1', { dryRun: true, workerId: 'w', now: new Date(Date.now() - 300_000) });
    expect(await store.recoverStale(cutoff())).toBe(1);
    await store.finishRun('r1', { status: 'completed', result: { finishedAt: now().toISOString(), rotables: 1, expired: [], deletedCount: 0, anchored: [], failures: [] } });
    expect((await prisma.rotatorRun.findUnique({ where: { id: 'r1' } })).status).toBe('interrupted');
  });

  it('4 workers no mesmo instante com 1 execução na fila: só 1 executa, e com o dry-run do worker', async () => {
    await prisma.rotatorConfig.create({ data: { id: 1, schedulerEnabled: false, clientsFolderId: 'clients-folder-id' } });
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    const exec = vi.fn(async () => ({ finishedAt: now().toISOString(), rotables: 2, expired: [{}], deletedCount: 1, anchored: [], failures: [] }));
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const workers = Array.from({ length: 4 }, (_, i) =>
      createWorker({ store, exec, log, workerId: `w${i}`, masterDryRun: true, timezone: 'UTC' }));

    await Promise.all(workers.map((w) => w.tick()));
    await Promise.all(workers.map((w) => w.running));

    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith({ runId: 'r1', dryRun: true });
    const run = await prisma.rotatorRun.findUnique({ where: { id: 'r1' } });
    expect(run).toMatchObject({ status: 'completed', dryRun: true, deletedCount: 1, expiredCount: 1 });
    expect((await prisma.rotatorLock.findUnique({ where: { id: 1 } })).runId).toBeNull();
    expect(await prisma.rotatorWorker.count()).toBe(4);
    expect(log.error).not.toHaveBeenCalled();
  });
});
