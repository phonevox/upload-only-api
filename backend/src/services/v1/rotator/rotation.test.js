import { describe, expect, it } from 'vitest';
import { classifyFolder, evaluateFolder } from './rotation.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const rotable = { id: 'folder1', name: 'acme/configuration', rotatePeriodDays: 7 };

const daysAgo = (d) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const file = (id, ageDays) => ({
  id,
  name: `backup-${id}.json`,
  createdTime: daysAgo(ageDays),
});

describe('evaluateFolder', () => {
  it('com keepLastFile desligado, uma pasta só com vencidos fica sem âncora (tudo expired)', () => {
    const { files, summary } = evaluateFolder({ ...rotable, keepLastFile: false }, [file('a', 10), file('b', 20)], NOW);
    expect(files.map((f) => f.status)).toEqual(['expired', 'expired']);
    expect(summary.anchored).toBe(0);
  });
  it('sem keepLastFile na config (registro antigo), continua ancorando o mais novo', () => {
    const { files } = evaluateFolder(rotable, [file('a', 10), file('b', 20)], NOW);
    expect(files.map((f) => f.status)).toEqual(['anchored', 'expired']);
  });
  it('marca como expired só o que passou do período e mantém o resto', () => {
    const { files, summary } = evaluateFolder(
      rotable,
      [file('a', 1), file('b', 6), file('c', 8), file('d', 30)],
      NOW,
    );
    const byId = Object.fromEntries(files.map((f) => [f.id, f.status]));
    expect(byId).toEqual({ a: 'active', b: 'active', c: 'expired', d: 'expired' });
    expect(summary).toMatchObject({ total: 4, active: 2, expired: 2, anchored: 0 });
  });

  it('ordena do mais novo para o mais velho', () => {
    const { files } = evaluateFolder(rotable, [file('old', 5), file('new', 1), file('mid', 3)], NOW);
    expect(files.map((f) => f.id)).toEqual(['new', 'mid', 'old']);
  });

  it('ancora o mais novo quando TODOS venceram (nunca apaga o último backup)', () => {
    const { files, summary } = evaluateFolder(rotable, [file('a', 20), file('b', 10), file('c', 40)], NOW);
    const byId = Object.fromEntries(files.map((f) => [f.id, f.status]));
    expect(byId).toEqual({ b: 'anchored', a: 'expired', c: 'expired' });
    expect(summary).toMatchObject({ anchored: 1, expired: 2, active: 0, anchoredFileName: 'backup-b.json' });
  });

  it('não ancora nada se existe ao menos um arquivo dentro do período', () => {
    const { files } = evaluateFolder(rotable, [file('a', 2), file('b', 40)], NOW);
    expect(files.some((f) => f.status === 'anchored')).toBe(false);
  });

  it('usa o limite exato: arquivo com exatamente N dias ainda é mantido', () => {
    const { files } = evaluateFolder(rotable, [file('edge', 7), file('new', 1)], NOW);
    expect(files.find((f) => f.id === 'edge')?.status).toBe('active');
  });

  it('pasta vazia gera resumo zerado', () => {
    const { files, summary } = evaluateFolder(rotable, [], NOW);
    expect(files).toEqual([]);
    expect(summary).toMatchObject({ total: 0, anchored: 0, anchoredFileName: null });
  });

  it('createdTime inválido nunca é apagado', () => {
    const { files } = evaluateFolder(rotable, [{ id: 'x', name: 'x', createdTime: '' }, file('old', 30)], NOW);
    expect(files.find((f) => f.id === 'x')?.status).toBe('active');
  });
});

describe('classifyFolder', () => {
  const summary = (over) => ({
    rotableId: 'f',
    rotableName: 'f',
    total: 0,
    expired: 0,
    active: 7,
    anchored: 0,
    anchoredFileName: null,
    expectedCount: 7,
    ...over,
  });

  it('anchored tem prioridade', () => {
    expect(classifyFolder(summary({ anchored: 1, active: 0 }))).toBe('anchored');
  });
  it('excess quando há mais ativos que o esperado', () => {
    expect(classifyFolder(summary({ active: 9 }))).toBe('excess');
  });
  it('starting quando há menos ativos que o esperado', () => {
    expect(classifyFolder(summary({ active: 3 }))).toBe('starting');
  });
  it('healthy quando bate com o esperado; expired não conta como excesso', () => {
    expect(classifyFolder(summary({ active: 7, expired: 5 }))).toBe('healthy');
  });
});
