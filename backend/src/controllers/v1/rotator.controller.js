import { updateRotatorConfigSchema, listRotatorRunsSchema } from "../../schemas/v1/rotator.schema.js";
import { getConfig, updateConfig, getManager, getStatus, listRuns, getRun } from "../../services/v1/rotator/index.js";

export async function getRotatorConfig(req, res) {
    return res.status(200).send(await getConfig());
}

export async function updateRotatorConfig(req, res) {
    const parsed = updateRotatorConfigSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
        return res.status(400).send({ error: parsed.error.format() });
    }
    req.logger.warn(`Rotator config changed by ${req.user.username}: ${JSON.stringify(parsed.data)}`);
    return res.status(200).send(await updateConfig(parsed.data));
}

export async function getRotatorStatus(req, res) {
    return res.status(200).send(await getStatus());
}

/** Dispara uma execução em segundo plano. `?dryRun=true` força simulação; nunca desliga o dry-run mestre. */
export async function startRotatorRun(req, res) {
    const outcome = getManager().start('http', req.query?.dryRun === 'true');
    if (!outcome.accepted) {
        return res.status(409).send({ error: 'already_running', runId: outcome.runId });
    }
    req.logger.info(`Rotator run ${outcome.runId} started by ${req.user.username} (dryRun=${outcome.dryRun})`);
    return res.status(202).send({ runId: outcome.runId, dryRun: outcome.dryRun });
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
