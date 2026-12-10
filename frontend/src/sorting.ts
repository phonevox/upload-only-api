export type SortDir = 'asc' | 'desc'
export type Sort<K extends string> = { key: K; dir: SortDir }
type Value = string | number | null | undefined

const cmp = (a: Value, b: Value) => {
  // vazio é o menor valor: no crescente vem primeiro (ex.: central que nunca enviou)
  if (a == null || a === '') return b == null || b === '' ? 0 : -1
  if (b == null || b === '') return 1
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { sensitivity: 'base' })
}

/** Ordena uma cópia pela coluna; o desempate (se houver) é sempre crescente. */
export function sortRows<T>(rows: T[], get: (r: T) => Value, dir: SortDir, tie?: (r: T) => Value): T[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => sign * cmp(get(a), get(b)) || (tie ? cmp(tie(a), tie(b)) : 0))
}

/**
 * Coluna nova começa no sentido mais útil dela; o 2º clique inverte; o 3º volta à ordem padrão da tabela.
 * Na coluna da ordem padrão os dois primeiros estados já cobrem tudo: alterna.
 */
export function nextSort<K extends string>(cur: Sort<K>, key: K, firstDir: SortDir, initial: Sort<K>): Sort<K> {
  if (cur.key !== key) return { key, dir: firstDir }
  if (cur.dir === firstDir) return { key, dir: firstDir === 'asc' ? 'desc' : 'asc' }
  return key === initial.key ? { key, dir: firstDir } : initial
}
