/** map com concorrência limitada, preservando a ordem do resultado. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** dd-MM-yyyy no fuso informado (usado no nome do arquivo anexado). */
export function formatDateBR(date, timeZone) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(date)
    .replaceAll('/', '-');
}

export function errorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
