import { describe, expect, it } from 'vitest';
import { buildHealthEmbeds, chunkLines, formatLine } from './report.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const base = {
  rotableId: 'id',
  rotableName: 'acme/configuration',
  total: 9,
  expired: 2,
  active: 7,
  anchored: 0,
  anchoredFileName: null,
  expectedCount: 7,
};

describe('formatLine', () => {
  it('healthy: só a contagem, mais ⟳ se houver vencidos', () => {
    expect(formatLine(base, 'healthy')).toBe('- **acme/configuration**7 `⟳2`');
  });
  it('excess/starting: mostra ativos/esperado', () => {
    expect(formatLine({ ...base, active: 9 }, 'excess')).toBe('- **acme/configuration**`(9/7)` `⟳2`');
  });
  it('anchored: mostra o arquivo preservado', () => {
    const s = { ...base, anchored: 1, expired: 0, active: 0, anchoredFileName: 'bk.json' };
    expect(formatLine(s, 'anchored')).toBe('- **acme/configuration**\n*`🔒 bk.json`*\n');
  });
});

describe('chunkLines', () => {
  it('divide em blocos respeitando o limite, sem blocos vazios', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `linha-${i}-${'x'.repeat(90)}`);
    const chunks = chunkLines(lines, 300);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length > 0 && c.length <= 300)).toBe(true);
    expect(chunks.join('\n').split('\n')).toHaveLength(10);
  });
});

describe('buildHealthEmbeds', () => {
  it('não gera embed para pastas saudáveis', () => {
    expect(buildHealthEmbeds([{ ...base, expired: 0 }], NOW)).toEqual([]);
  });

  it('ordena por criticidade: ancorados, acima, abaixo', () => {
    const embeds = buildHealthEmbeds(
      [
        { ...base, rotableName: 'low', active: 2 },
        { ...base, rotableName: 'high', active: 9 },
        { ...base, rotableName: 'anch', active: 0, anchored: 1, anchoredFileName: 'f.json' },
      ],
      NOW,
    );
    expect(embeds.map((e) => e.title)).toEqual([
      '🔒 Ancorados (1)',
      '📈 Acima do Esperado (1)',
      '⏳ Abaixo do Esperado (1)',
    ]);
  });

  it('adiciona "Parte X/Y" quando a categoria precisa ser dividida', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({
      ...base,
      rotableName: `cliente-${i}-${'y'.repeat(40)}/configuration`,
      active: 2,
    }));
    const embeds = buildHealthEmbeds(many, NOW);
    expect(embeds.length).toBeGreaterThan(1);
    expect(embeds[0]?.footer?.text).toBe(`Parte 1/${embeds.length}`);
    expect(embeds.every((e) => (e.description ?? '').length <= 4096)).toBe(true);
  });
});
