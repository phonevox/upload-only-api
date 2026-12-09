import { describe, it, expect, vi } from 'vitest';
import { resolveRotables, hasTargets } from './targets.js';

const log = { info: vi.fn(), error: vi.fn() };
const base = { configurationFolderName: 'configuration', rotatePeriodDays: 30, keepLastFile: true, concurrency: 2 };

describe('pastas da rotação', () => {
  it('sem pasta de clientes, roda só nas outras pastas (sem listar o Drive)', async () => {
    const drive = { listSubfolders: vi.fn() };
    const { rotables } = await resolveRotables(drive, { ...base, clientsFolderId: null, manual: [{ id: 'm1', name: 'avulsa' }] }, log);
    expect(drive.listSubfolders).not.toHaveBeenCalled();
    expect(rotables.map((r) => r.id)).toEqual(['m1']);
  });

  it('tem o que rotacionar: pasta de clientes ou alguma outra pasta', () => {
    expect(hasTargets({ clientsFolderId: null, manualRotate: [] })).toBe(false);
    expect(hasTargets({ clientsFolderId: '', manualRotate: undefined })).toBe(false);
    expect(hasTargets({ clientsFolderId: 'abc', manualRotate: [] })).toBe(true);
    expect(hasTargets({ clientsFolderId: null, manualRotate: [{ id: 'm', name: 'x' }] })).toBe(true);
  });
});
