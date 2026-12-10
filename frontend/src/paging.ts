export const PAGE_SIZE = 10

/** Fatia uma página (1 = primeira). Página fora do intervalo vira a mais próxima válida. */
export function paginate<T>(rows: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const p = Math.min(Math.max(1, page), pages)
  const start = (p - 1) * size
  return { rows: rows.slice(start, start + size), page: p, pages, from: rows.length ? start + 1 : 0, to: Math.min(start + size, rows.length) }
}
