import { describe, expect, it, vi } from 'vitest';
import { RunManager } from './runner.js';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

function setup(masterDryRun) {
  let release;
  const saved = [];
  const exec = vi.fn(
    (opts) => new Promise((resolve) => {
      release = () => resolve({ ...opts, finishedAt: 'x', deletedCount: 0, failures: [] });
    }),
  );
  const persist = async (r) => void saved.push(r);
  return { manager: new RunManager(exec, masterDryRun, log, persist), exec, saved, release: () => release() };
}

describe('RunManager', () => {
  it('dry-run mestre não pode ser contornado pelo gatilho manual', async () => {
    const { manager, exec, release } = setup(true);
    const out = manager.start('http', false);
    expect(out).toMatchObject({ accepted: true, dryRun: true });
    expect(exec).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true }));
    release();
    await out.done;
  });

  it('?dryRun=true força simulação mesmo com o mestre liberado', async () => {
    const { manager, release } = setup(false);
    const out = manager.start('http', true);
    expect(out.dryRun).toBe(true);
    release();
    await out.done;
  });

  it('bloqueia execução concorrente e salva início e fim, em ordem', async () => {
    const { manager, saved, release } = setup(false);
    const first = manager.start('cron');
    expect(manager.start('http')).toEqual({ accepted: false, runId: first.runId });
    release();
    await first.done;
    expect(saved.map((r) => r.status)).toEqual(['running', 'completed']);
    expect(saved[1]).toMatchObject({ runId: first.runId, source: 'cron', result: { deletedCount: 0 } });
    expect(manager.running).toBe(false);
  });

  it('falha ao salvar não derruba a execução', async () => {
    const manager = new RunManager(async () => ({ finishedAt: 'x' }), true, log, async () => { throw new Error('db off'); });
    const out = manager.start('cron');
    await out.done;
    expect(manager.running).toBe(false);
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ err: 'db off' }), 'falha ao salvar execução');
  });

  it('erro (inclusive síncrono) vira registro failed e libera nova execução', async () => {
    const saved = [];
    const manager = new RunManager(() => { throw new Error('sem config'); }, true, log, async (r) => void saved.push(r));
    const out = manager.start('cron');
    await out.done;
    expect(saved.at(-1)).toMatchObject({ status: 'failed', error: 'sem config' });
    expect(manager.running).toBe(false);
  });
});
