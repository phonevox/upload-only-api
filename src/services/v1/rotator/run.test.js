import { describe, expect, it, vi } from 'vitest';
import { runRotation } from './run.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const daysAgo = (d) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const f = (id, ageDays) => ({ id, name: `${id}.json`, createdTime: daysAgo(ageDays) });

/** Drive em memória: pastas -> subpastas e pastas -> arquivos. */
function fakeDrive(tree) {
  const deleted = [];
  const drive = {
    listSubfolders: async (id) => tree.folders[id] ?? [],
    listFiles: async (id) => {
      if (tree.failListing?.includes(id)) throw new Error('boom listing');
      return tree.files[id] ?? [];
    },
    deleteFile: async (id) => {
      if (tree.failDelete?.includes(id)) throw new Error('boom delete');
      deleted.push(id);
    },
  };
  return { drive, deleted };
}

function setup(tree, manual = []) {
  const { drive, deleted } = fakeDrive(tree);
  const sent = [];
  const notifier = {
    sendEmbeds: vi.fn(async (embeds, file) => void sent.push({ embeds, file })),
  };
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const deps = {
    drive,
    notifier,
    log,
    serviceName: 'rotator',
    timezone: 'America/Sao_Paulo',
    now: () => NOW,
    targets: {
      clientsFolderId: 'clients',
      configurationFolderName: 'configuration',
      manual,
      rotatePeriodDays: 7,
      concurrency: 3,
    },
  };
  return { deps, deleted, sent, log };
}

const tree = () => ({
  folders: {
    clients: [
      { id: 'acme', name: 'acme' },
      { id: 'globex', name: 'globex' },
    ],
    acme: [
      { id: 'acme-config', name: 'configuration' },
      { id: 'acme-other', name: 'outros' },
    ],
    globex: [{ id: 'globex-config', name: 'configuration' }],
  },
  files: {
    'acme-config': [f('a1', 1), f('a2', 10), f('a3', 20)],
    'globex-config': [f('g1', 15), f('g2', 30)], // todos vencidos -> g1 ancorado
    'manual-1': [f('m1', 2), f('m2', 9)],
  },
});

describe('runRotation', () => {
  it('apaga só o vencido, preserva o ancorado e inclui pastas manuais', async () => {
    const { deps, deleted } = setup(tree(), [{ id: 'manual-1', name: 'Manual 1' }]);
    const res = await runRotation(deps, { dryRun: false, runId: 'r1' });

    expect(deleted.sort()).toEqual(['a2', 'a3', 'g2', 'm2']);
    expect(res.deletedCount).toBe(4);
    expect(res.rotables).toBe(3);
    expect(res.anchored).toEqual([{ folder: 'globex/configuration', fileName: 'g1.json' }]);
    expect(res.failures).toEqual([]);
  });

  it('só considera a subpasta "configuration" de cada empresa', async () => {
    const { deps } = setup(tree());
    const res = await runRotation(deps, { dryRun: true, runId: 'r2' });
    expect(res.folders.map((x) => x.rotableName).sort()).toEqual([
      'acme/configuration',
      'globex/configuration',
    ]);
  });

  it('dry-run não apaga nada, mas lista o que seria apagado', async () => {
    const { deps, deleted } = setup(tree());
    const res = await runRotation(deps, { dryRun: true, runId: 'r3' });
    expect(deleted).toEqual([]);
    expect(res.deletedCount).toBe(0);
    expect(res.expired.map((e) => e.fileId).sort()).toEqual(['a2', 'a3', 'g2']);
  });

  it('falha ao listar uma pasta não apaga nada dela e não interrompe as outras', async () => {
    const t = { ...tree(), failListing: ['acme-config'] };
    const { deps, deleted, sent } = setup(t);
    const res = await runRotation(deps, { dryRun: false, runId: 'r4' });

    expect(deleted).toEqual(['g2']);
    expect(res.failures).toMatchObject([{ stage: 'list', target: 'acme/configuration' }]);
    expect(sent.at(-1)?.embeds[0]?.title).toContain('1 falha');
  });

  it('falha ao apagar um arquivo é registrada e os demais seguem', async () => {
    const t = { ...tree(), failDelete: ['a2'] };
    const { deps, deleted } = setup(t);
    const res = await runRotation(deps, { dryRun: false, runId: 'r5' });

    expect(deleted.sort()).toEqual(['a3', 'g2']);
    expect(res.failures).toMatchObject([{ stage: 'delete', target: 'acme/configuration/a2.json' }]);
  });

  it('deduplica pasta que aparece como manual e como automática', async () => {
    const { deps, deleted } = setup(tree(), [{ id: 'acme-config', name: 'Acme manual' }]);
    const res = await runRotation(deps, { dryRun: false, runId: 'r6' });
    expect(res.rotables).toBe(2);
    expect(deleted.filter((id) => id === 'a2')).toHaveLength(1);
  });

  it('envia o aviso de início com o JSON anexado e o relatório de saúde', async () => {
    const { deps, sent } = setup(tree());
    await runRotation(deps, { dryRun: true, runId: 'r7' });
    expect(sent[0]?.embeds[0]?.title).toContain('Executando');
    expect(sent[0]?.file?.name).toBe('rotator-execution-09-12-2026.json');
    expect(sent[1]?.embeds.map((e) => e.title)).toContain('🔒 Ancorados (1)');
  });

  it('erro fatal (ex.: pasta de clientes inacessível) avisa no Discord e relança', async () => {
    const { deps, sent } = setup(tree());
    deps.drive.listSubfolders = async () => {
      throw new Error('invalid_grant');
    };
    await expect(runRotation(deps, { dryRun: false, runId: 'r8' })).rejects.toThrow('invalid_grant');
    expect(sent.at(-1)?.embeds[0]?.title).toContain('execução abortada');
  });
});
