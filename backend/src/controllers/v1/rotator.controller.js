import { updateRotatorConfigSchema, listRotatorRunsSchema } from "../../schemas/v1/rotator.schema.js";
import { getConfig, updateConfig, enqueueRun, getStatus, listRuns, getRun } from "../../services/v1/rotator/index.js";
import { auditReq, diff } from "../../services/v1/audit/request.js";

export async function getRotatorConfig(req, res) {
    return res.status(200).send(await getConfig());
}

export async function updateRotatorConfig(req, res) {
    const parsed = updateRotatorConfigSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        return res.status(400).send({ error: parsed.error.format() });
    }
    req.logger.warn(`Rotator config changed by ${req.user.username}: ${JSON.stringify(parsed.data)}`);
    const before = await getConfig();
    const saved = await updateConfig(parsed.data);
    auditReq(req, 'retention.update', { details: { changes: diff(before, parsed.data) } });
    return res.status(200).send(saved);
}

export async function getRotatorStatus(req, res) {
    return res.status(200).send(await getStatus());
}

/**
 * Enfileira uma execução; um worker pega em seguida. `?dryRun=true` pede simulação.
 * O dry-run efetivo é decidido pelo worker (ROTATOR_DRY_RUN dele) e aparece no registro da execução.
 */
export async function startRotatorRun(req, res) {
    const dryRun = req.query?.dryRun === 'true';
    const outcome = await enqueueRun({ requestedDryRun: dryRun });
    if (!outcome.accepted) {
        auditReq(req, 'rotator.request', { target: outcome.runId, ok: false, details: { dryRun, reason: 'already_pending' } });
        return res.status(409).send({ error: 'already_pending', runId: outcome.runId, status: outcome.status });
    }
    req.logger.info(`Rotator run ${outcome.runId} queued by ${req.user.username}`);
    auditReq(req, 'rotator.request', { target: outcome.runId, details: { dryRun, workersOnline: outcome.workersOnline } });
    return res.status(202).send({ runId: outcome.runId, status: 'queued', workersOnline: outcome.workersOnline });
}

export async function listRotatorRuns(req, res) {
    const parsed = listRotatorRunsSchema.safeParse(req.query ?? {});
    if (!parsed.success) {
        return res.status(400).send({ error: parsed.error.format() });
    }
    return res.status(200).send({ data: await listRuns(parsed.data) });
}

/** :id = runId ou "last". */
export async function getRotatorRun(req, res) {
    const run = await getRun(req.params.id);
    if (!run) return res.status(404).send({ error: 'run_not_found' });
    return res.status(200).send(run);
}
