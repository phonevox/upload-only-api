/** Pasta no padrão do pvx autobackup: clientes/<cliente>-<contrato>-<empresa>. null se faltar algum campo. */
export function conventionRootPath(cliente: string, contrato: string, empresa: string): string | null {
  const [c, k, e] = [cliente.trim(), contrato.trim(), empresa.trim().toLowerCase().replace(/\s+/g, '-')]
  return c && k && e ? `clientes/${c}-${k}-${e}` : null
}
