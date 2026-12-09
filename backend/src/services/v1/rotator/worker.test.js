import { describe, expect, it, vi } from 'vitest';
import { createWorker } from './worker.js';

/** Fila em memória com a mesma semântica do store.js (operações condicionais). */
function memoryStore(config = {}) {
  const s = {
    config: { schedulerEnabled: false, cronSchedule: '30 7 * * *', clientsFolderId: 'clients-folder', ...config },
    runs: new Map(),
    lock: { runId: null, heartbeatAt: null },
    workers: new Map(),
    getConfig: async () => s.config,
    enqueue: async ({ id, source, requestedDryRun }) => {
      if (s.runs.has(id)) return false;
      s.runs.set(id, { id, source, status: 'queued', requestedDryRun, queuedAt: s.runs.size });
      return true;
    },
    nextQueued: async () => [...s.runs.values()].filter((r) => r.status === 'queued').sort((a, b) => a.queuedAt - b.queuedAt)[0] ?? null,
    recoverStale: async (cutoff) => {
      const ids = [];
      for (const r of s.runs.values()) if (r.status === 'running' && r.heartbeatAt < cutoff) { r.status = 'interrupted'; ids.push(r.id); }
      return ids;
    },
    acquireLock: async (runId, now, cutoff) => {
      if (s.lock.runId && s.lock.heartbeatAt >= cutoff) return false;
      s.lock = { runId, heartbeatAt: now };
      return true;
    },
    releaseLock: async (runId) => { if (s.lock.runId === runId) s.lock = { runId: null, heartbeatAt: null }; },
    claimRun: async (runId, { dryRun, workerId, now }) => {
      const r = s.runs.get(runId);
      if (r?.status !== 'queued') return false;
      Object.assign(r, { status: 'running', dryRun, workerId, heartbeatAt: now });
      return true;
    },
    heartbeat: async () => {},
    finishRun: async (runId, data) => {
      const r = s.runs.get(runId);
      if (r?.status === 'running') Object.assign(r, data);
    },
    seen: async (w) => void s.workers.set(w.id, w),
    gone: async (id) => void s.workers.delete(id),
  };
  return s;
}

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

/** exec controlável: cada chamada fica pendente até release()/fail(). */
function controllableExec() {
  const calls = [];
  const exec = vi.fn((opts) => new Promise((resolve, reject) => {
    calls.push({ opts, release: () => resolve({ finishedAt: new Date().toISOString(), rotables: 0, expired: [], deletedCount: 0, anchored: [], failures: [] }), fail: reject });
  }));
  return { exec, calls };
}

const worker = (store, exec, over = {}) =>
  createWorker({ store, exec, log, workerId: over.workerId ?? 'w1', masterDryRun: true, timezone: 'UTC', schedule: vi.fn(() => ({ stop: vi.fn() })), ...over });

describe('worker do rotator', () => {
  it('avisa o fim de cada execução (concluída e falhada) para a auditoria', async () => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    const onFinished = vi.fn();
    await store.enqueue({ id: 'ok', source: 'cron', requestedDryRun: false });
    const w = worker(store, exec, { onFinished });
    await w.tick();
    calls[0].release();
    await w.running;
    expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ runId: 'ok', status: 'completed', dryRun: true, result: expect.any(Object) }));

    await store.enqueue({ id: 'bad', source: 'http', requestedDryRun: true });
    await w.tick();
    calls[1].fail(new Error('drive fora'));
    await w.running;
    expect(onFinished).toHaveBeenLastCalledWith(expect.objectContaining({ runId: 'bad', status: 'failed', error: 'drive fora' }));
  });

  it('execução órfã e worker encerrado avisam interrupted', async () => {
    const store = memoryStore();
    const { exec } = controllableExec();
    const onFinished = vi.fn();
    store.runs.set('orfa', { id: 'orfa', status: 'running', heartbeatAt: new Date(0), dryRun: false });
    const w = worker(store, exec, { onFinished });
    await w.tick();
    expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ runId: 'orfa', status: 'interrupted' }));

    await store.enqueue({ id: 'r2', source: 'http', requestedDryRun: false });
    await w.tick();
    await w.stop();
    expect(onFinished).toHaveBeenLastCalledWith(expect.objectContaining({ runId: 'r2', status: 'interrupted' }));
  });

  it('um onFinished que lança não quebra o worker', async () => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    const w = worker(store, exec, { onFinished: () => { throw new Error('x'); } });
    await w.tick();
    calls[0].release();
    await w.running;
    expect(store.runs.get('r1').status).toBe('completed');
    expect(store.lock.runId).toBeNull();
  });

  it.each([
    [true, false, true],
    [true, true, true],
    [false, true, true],
    [false, false, false],
  ])('dry-run: mestre=%s + pedido=%s => efetivo=%s (a API nunca contorna o mestre)', async (master, requested, effective) => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: requested });
    const w = worker(store, exec, { masterDryRun: master });
    await w.tick();
    expect(exec).toHaveBeenCalledWith({ runId: 'r1', dryRun: effective });
    expect(store.runs.get('r1')).toMatchObject({ status: 'running', dryRun: effective });
    calls[0].release();
    await w.running;
    expect(store.runs.get('r1').status).toBe('completed');
    expect(store.lock.runId).toBeNull();
  });

  it('dois workers: só um executa por vez; o segundo pega a próxima depois', async () => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    await store.enqueue({ id: 'r2', source: 'http', requestedDryRun: false });
    const a = worker(store, exec, { workerId: 'a' });
    const b = worker(store, exec, { workerId: 'b' });
    await Promise.all([a.tick(), b.tick()]);
    expect(exec).toHaveBeenCalledTimes(1);

    calls[0].release();
    await (a.running ?? b.running);
    await b.tick();
    expect(exec).toHaveBeenCalledTimes(2);
    expect(store.runs.get('r2')).toMatchObject({ status: 'running', workerId: 'b' });
  });

  it('cron com N workers no mesmo minuto enfileira uma vez só', async () => {
    const store = memoryStore();
    const now = new Date('2026-12-09T10:30:12Z');
    await worker(store, vi.fn(), { workerId: 'a' }).enqueueCron(now);
    await worker(store, vi.fn(), { workerId: 'b' }).enqueueCron(new Date('2026-12-09T10:30:48Z'));
    expect([...store.runs.keys()]).toEqual(['cron-2026-12-09T10:30:00.000Z']);
  });

  it('worker morto: depois do prazo, outro marca interrupted e assume a fila', async () => {
    const store = memoryStore();
    const t0 = new Date('2026-12-09T10:00:00Z');
    await store.enqueue({ id: 'dead', source: 'cron', requestedDryRun: false });
    await store.enqueue({ id: 'next', source: 'http', requestedDryRun: false });
    const { exec } = controllableExec();
    await worker(store, exec, { workerId: 'a' }).tick(t0); // "a" pega e morre (nunca libera)

    const b = worker(store, exec, { workerId: 'b' });
    await b.tick(new Date(t0.getTime() + 60_000)); // ainda dentro do prazo
    expect(store.runs.get('next').status).toBe('queued');

    await b.tick(new Date(t0.getTime() + 121_000)); // passou do prazo (staleMs = 120s)
    expect(store.runs.get('dead').status).toBe('interrupted');
    expect(store.runs.get('next')).toMatchObject({ status: 'running', workerId: 'b' });
  });

  it('falha na execução vira failed e libera a trava', async () => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    const w = worker(store, exec);
    await w.tick();
    calls[0].fail(new Error('invalid_grant'));
    await w.running;
    expect(store.runs.get('r1')).toMatchObject({ status: 'failed', error: 'invalid_grant' });
    expect(store.lock.runId).toBeNull();
  });

  it('stop() no meio da execução: interrupted na hora, e o fim tardio não sobrescreve', async () => {
    const store = memoryStore();
    const { exec, calls } = controllableExec();
    await store.enqueue({ id: 'r1', source: 'http', requestedDryRun: false });
    const w = worker(store, exec);
    await w.tick();
    await w.stop();
    expect(store.runs.get('r1').status).toBe('interrupted');
    expect(store.lock.runId).toBeNull();
    expect(store.workers.has('w1')).toBe(false);

    calls[0].release();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.runs.get('r1').status).toBe('interrupted');
  });

  it('reagenda o cron quando a config muda e desliga sem clientsFolderId', async () => {
    const store = memoryStore({ schedulerEnabled: true });
    const task = { stop: vi.fn() };
    const schedule = vi.fn(() => task);
    const w = worker(store, vi.fn(), { schedule });
    await w.tick();
    await w.tick();
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenLastCalledWith('30 7 * * *', expect.any(Function), { timezone: 'UTC' });

    store.config.cronSchedule = '0 3 * * *';
    await w.tick();
    expect(task.stop).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenLastCalledWith('0 3 * * *', expect.any(Function), { timezone: 'UTC' });

    store.config.clientsFolderId = null;
    await w.tick();
    expect(task.stop).toHaveBeenCalledTimes(2);
    expect(store.workers.get('w1').cronSchedule).toBeNull();
  });
});
