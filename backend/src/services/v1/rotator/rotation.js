/**
 * Status de cada arquivo:
 * expired  -> mais velho que o período de retenção; pode ser apagado
 * active   -> dentro do período; mantido
 * anchored -> já passou do período, mas é o último backup da pasta; mantido
 *
 * Rotable (pasta sujeita a rotação): { id, name, rotatePeriodDays, keepLastFile? } (keepLastFile ausente = true)
 * DriveItem: { id, name, createdTime (ISO 8601) }
 */

const DAY_MS = 24 * 60 * 60 * 1000;

// createdTime inválido nunca pode virar "expired" (comparações com NaN são false);
// para ordenar, tratamos como o mais novo.
function timestamp(file) {
  const t = Date.parse(file.createdTime);
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

/**
 * Regra de rotação de UMA pasta:
 *  - arquivo criado antes de (agora - período) é "expired";
 *  - se TODOS estão expired, o mais novo vira "anchored" e é preservado
 *    (a não ser que keepLastFile seja false: aí a pasta pode ficar vazia).
 */
export function evaluateFolder(rotable, files, now) {
  const sorted = [...files].sort((a, b) => timestamp(b) - timestamp(a)); // mais novo primeiro
  const threshold = now.getTime() - rotable.rotatePeriodDays * DAY_MS;

  const statuses = sorted.map((f) => (Date.parse(f.createdTime) < threshold ? 'expired' : 'active'));
  if (rotable.keepLastFile !== false && statuses.length > 0 && !statuses.includes('active')) {
    statuses[0] = 'anchored';
  }

  const evaluated = sorted.map((f, i) => ({ ...f, status: statuses[i] }));
  const anchoredFile = evaluated.find((f) => f.status === 'anchored');

  return {
    files: evaluated,
    summary: {
      rotableId: rotable.id,
      rotableName: rotable.name,
      total: evaluated.length,
      expired: statuses.filter((s) => s === 'expired').length,
      active: statuses.filter((s) => s === 'active').length,
      anchored: anchoredFile ? 1 : 0,
      anchoredFileName: anchoredFile?.name ?? null,
      // Baseline de "quantidade esperada": 1 backup/dia dentro do período.
      expectedCount: rotable.rotatePeriodDays,
    },
  };
}

/**
 * Saúde da pasta: 'anchored' | 'excess' | 'starting' | 'healthy'.
 * Só conta "active": arquivos "expired" já são esperados e aguardam remoção, então não são excesso.
 */
export function classifyFolder(s) {
  if (s.anchored) return 'anchored';
  if (s.expectedCount > 0) {
    if (s.active > s.expectedCount) return 'excess';
    if (s.active < s.expectedCount) return 'starting';
  }
  return 'healthy';
}
