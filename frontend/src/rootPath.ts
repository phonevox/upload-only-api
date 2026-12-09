// Mesmo formato que o backend aceita para a pasta e o nome: minúsculas, números e -.
const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '')

/** Pasta no padrão do pvx autobackup: clientes/<cliente>-<contrato>-<empresa>. null se faltar algum campo. */
export function conventionRootPath(cliente: string, contrato: string, empresa: string): string | null {
  const [c, k, e] = [slug(cliente), slug(contrato), slug(empresa)]
  return c && k && e ? `clientes/${c}-${k}-${e}` : null
}
