import { describe, it, expect } from 'vitest';
import { runAuditEvent } from './run.js';

describe('runAuditEvent', () => {
  it('concluída sem falhas é ok', () => {
    const e = runAuditEvent({ runId: 'r', status: 'completed', dryRun: false, result: { rotables: [1, 2], expired: [1], deletedCount: 1, failures: [] } });
    expect(e).toMatchObject({ actorType: 'system', action: 'rotator.run', target: 'r', ok: true, details: { pastas: 2, vencidos: 1, apagados: 1, falhas: 0 } });
  });
  it('concluída com falhas de pasta ou de exclusão não é ok', () => {
    expect(runAuditEvent({ runId: 'r', status: 'completed', dryRun: false, result: { rotables: [], expired: [], deletedCount: 0, failures: [{ stage: 'delete' }] } }).ok).toBe(false);
  });
  it('interrompida ou falhada não é ok e leva o erro', () => {
    expect(runAuditEvent({ runId: 'r', status: 'interrupted', dryRun: true, error: 'x' })).toMatchObject({ ok: false, details: { status: 'interrupted', error: 'x' } });
  });
});
