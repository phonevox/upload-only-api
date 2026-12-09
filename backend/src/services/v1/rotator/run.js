import { buildFailureEmbed, buildFatalEmbed, buildHealthEmbeds, buildStartEmbed } from './report.js';
import { evaluateFolder } from './rotation.js';
import { resolveRotables } from './targets.js';
import { errorMessage, formatDateBR, mapLimit } from './util.js';

/**
 * deps: { drive, notifier, log, serviceName, timezone, targets, now? }
 *   targets: ver resolveRotables em targets.js
 *
 * Resultado: { runId, dryRun, startedAt, finishedAt, rotables, folders, expired, deletedCount, anchored, failures }
 *   expired: arquivos vencidos (apagados, ou que seriam apagados em dry-run)
 *   anchored: pastas cujo último backup foi preservado por já ter vencido
 */

/** Executa a rotação; se abortar por erro inesperado, avisa no Discord e relança. */
export async function runRotation(deps, opts) {
  try {
    return await execute(deps, opts);
  } catch (err) {
    deps.log.error({ runId: opts.runId, err: errorMessage(err) }, 'execução abortada');
    await deps.notifier.sendEmbeds([
      buildFatalEmbed({ serviceName: deps.serviceName, message: errorMessage(err), runId: opts.runId, now: new Date() }),
    ]);
    throw err;
  }
}

async function execute(deps, opts) {
  const { drive, notifier, log, targets } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const startedAt = now.toISOString();
  const base = { runId: opts.runId, dryRun: opts.dryRun };

  // 1. Alvos
  const { rotables, failures } = await resolveRotables(drive, targets, log);
  log.info({ ...base, rotables: rotables.length }, 'ROs encontrados');

  await notifier.sendEmbeds(
    [buildStartEmbed({ serviceName: deps.serviceName, targetCount: rotables.length, dryRun: opts.dryRun, runId: opts.runId, now })],
    {
      name: `rotator-execution-${formatDateBR(now, deps.timezone)}.json`,
      content: JSON.stringify(
        { rotate_period_days: targets.rotatePeriodDays, keep_last_file: targets.keepLastFile !== false, dry_run: opts.dryRun, targets: rotables.map((r) => r.name) },
        null,
        2,
      ),
    },
  );

  // 2. Listar e avaliar cada pasta. Se a listagem falhar, a pasta é pulada
  //    (nunca se apaga nada com base em dados incompletos).
  const evaluations = await mapLimit(rotables, targets.concurrency, async (rotable) => {
    try {
      const files = await drive.listFiles(rotable.id);
      return evaluateFolder(rotable, files, now);
    } catch (err) {
      failures.push({ stage: 'list', target: rotable.name, message: errorMessage(err) });
      log.error({ ...base, folder: rotable.name, err: errorMessage(err) }, 'falha ao listar arquivos');
      return null;
    }
  });

  // Pastas sem arquivos não aparecem (mesmo comportamento do workflow original).
  const folders = evaluations.filter((e) => e !== null && e.summary.total > 0).map((e) => e.summary);

  // 3. Relatório de saúde (antes das exclusões, como no original)
  await notifier.sendEmbeds(buildHealthEmbeds(folders, now));

  // 4. Exclusões
  const expired = [];
  const anchored = [];
  const toDelete = [];
  for (const e of evaluations) {
    if (!e) continue;
    for (const file of e.files) {
      if (file.status === 'expired') toDelete.push({ folder: e.summary.rotableName, file });
      else if (file.status === 'anchored') anchored.push({ folder: e.summary.rotableName, fileName: file.name });
    }
  }

  let deletedCount = 0;
  for (const { folder, file } of toDelete) {
    const entry = { folder, fileId: file.id, fileName: file.name, createdTime: file.createdTime };
    expired.push(entry);
    if (opts.dryRun) {
      log.info({ ...base, ...entry }, 'dry-run: arquivo seria apagado');
      continue;
    }
    try {
      await drive.deleteFile(file.id);
      deletedCount++;
      log.info({ ...base, ...entry }, 'arquivo apagado');
    } catch (err) {
      failures.push({ stage: 'delete', target: `${folder}/${file.name}`, message: errorMessage(err) });
      log.error({ ...base, ...entry, err: errorMessage(err) }, 'falha ao apagar arquivo');
    }
  }

  // 5. Falhas
  if (failures.length > 0) {
    await notifier.sendEmbeds([
      buildFailureEmbed({ serviceName: deps.serviceName, failures, runId: opts.runId, now: new Date() }),
    ]);
  }

  const result = {
    ...base,
    startedAt,
    finishedAt: new Date().toISOString(),
    rotables: rotables.length,
    folders,
    expired,
    deletedCount,
    anchored,
    failures,
  };
  log.info(
    {
      ...base,
      rotables: result.rotables,
      expired: expired.length,
      deleted: deletedCount,
      anchored: anchored.length,
      failures: failures.length,
    },
    'execução concluída',
  );
  return result;
}
