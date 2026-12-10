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

/** Clicar na mesma coluna inverte; numa coluna nova, começa no sentido mais útil dela. */
export const nextSort = <K extends string>(cur: Sort<K>, key: K, firstDir: SortDir): Sort<K> =>
  cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir }
