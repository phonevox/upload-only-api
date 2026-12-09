import { errorMessage, mapLimit } from './util.js';

/**
 * Resolve as pastas a rotacionar:
 *  1. rotates manuais (lista fixa da configuração);
 *  2. automático: <clients>/<empresa>/<configurationFolderName> para cada empresa.
 * Duplicatas (mesmo id) são descartadas; o manual tem precedência.
 *
 * Falha ao listar a pasta de clientes aborta a execução (lança erro);
 * falha em uma empresa específica é registrada e as demais seguem.
 *
 * opts: { clientsFolderId, configurationFolderName, manual: [{id, name}], rotatePeriodDays, keepLastFile, concurrency }
 * Failure: { stage: 'targets' | 'list' | 'delete', target, message }
 */
/** Há o que rotacionar? A pasta de clientes ou ao menos uma das outras pastas. */
export const hasTargets = (c) => !!c?.clientsFolderId || (c?.manualRotate?.length ?? 0) > 0;

export async function resolveRotables(drive, opts, log) {
  const failures = [];
  const byId = new Map();

  for (const m of opts.manual) {
    byId.set(m.id, { id: m.id, name: m.name, rotatePeriodDays: opts.rotatePeriodDays, keepLastFile: opts.keepLastFile });
  }

  // sem pasta de clientes, só as outras pastas
  const companies = opts.clientsFolderId ? await drive.listSubfolders(opts.clientsFolderId) : [];
  log.info({ companies: companies.length }, 'empresas encontradas');

  const perCompany = await mapLimit(companies, opts.concurrency, async (company) => {
    try {
      const subfolders = await drive.listSubfolders(company.id);
      return subfolders
        .filter((f) => f.name === opts.configurationFolderName)
        .map((f) => ({ id: f.id, name: `${company.name}/${f.name}`, rotatePeriodDays: opts.rotatePeriodDays, keepLastFile: opts.keepLastFile }));
    } catch (err) {
      failures.push({ stage: 'targets', target: company.name, message: errorMessage(err) });
      log.error({ company: company.name, err: errorMessage(err) }, 'falha ao listar empresa');
      return [];
    }
  });

  for (const r of perCompany.flat()) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  return { rotables: [...byId.values()], failures };
}
