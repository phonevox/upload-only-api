import cron from 'node-cron'
import { errorMessage } from './util.js'

/**
 * Loop do worker. A cada `pollMs`:
 *  1. relê a config e (re)agenda o cron se mudou;
 *  2. registra presença;
 *  3. se está livre: recupera execuções órfãs, pega a próxima da fila, trava globalmente e executa.
 *
 * O dry-run efetivo é decidido AQUI, com o ROTATOR_DRY_RUN do worker: a API só registra o pedido.
 */
export function createWorker({
    store, exec, log, workerId, masterDryRun, timezone,
    onFinished = () => {}, // ({ runId, status, dryRun, result?, error? }) => void; para a auditoria
    pollMs = 5_000, heartbeatMs = 15_000, staleMs = 120_000,
    schedule = cron.schedule,
}) {
    let cronTask, cronKey, timer, runningId = null, running = null, stopped = false

    async function syncSchedule(config) {
        const key = config.schedulerEnabled && config.clientsFolderId ? config.cronSchedule : null
        if (key === cronKey) return
        await cronTask?.stop()
        cronTask = undefined
        cronKey = key
        if (!key) return log.info({ workerId }, 'agendamento do rotator desligado')
        cronTask = schedule(key, () => void enqueueCron().catch((e) => log.error({ err: errorMessage(e) }, 'falha ao enfileirar cron')), { timezone })
        log.info({ workerId, cron: key, timezone, masterDryRun }, 'agendamento do rotator ativo')
    }

    /** id por minuto: com N workers o cron dispara N vezes, mas só o primeiro insert vale. */
    async function enqueueCron(now = new Date()) {
        const minute = new Date(now)
        minute.setSeconds(0, 0)
        if (await store.enqueue({ id: `cron-${minute.toISOString()}`, source: 'cron', requestedDryRun: false })) {
            log.info({ workerId }, 'execução agendada enfileirada')
        }
    }

    async function tick(now = new Date()) {
        await syncSchedule(await store.getConfig())
        await store.seen({ id: workerId, masterDryRun, cronSchedule: cronKey ?? null, now })
        if (running || stopped) return

        const cutoff = new Date(now.getTime() - staleMs)
        const recovered = await store.recoverStale(cutoff)
        if (recovered.length) {
            log.warn({ recovered }, 'execuções órfãs marcadas como interrupted')
            for (const runId of recovered) await notify({ runId, status: 'interrupted', error: 'worker parou de responder durante a execução' })
        }

        const run = await store.nextQueued()
        if (!run) return
        if (!(await store.acquireLock(run.id, now, cutoff))) return // outra execução em andamento

        const dryRun = masterDryRun || run.requestedDryRun
        if (!(await store.claimRun(run.id, { dryRun, workerId, now }))) {
            await store.releaseLock(run.id)
            return
        }
        log.info({ runId: run.id, workerId, dryRun }, 'execução iniciada')
        runningId = run.id
        running = execute(run.id, dryRun).finally(() => {
            runningId = null
            running = null
        })
    }

    async function execute(runId, dryRun) {
        const hb = setInterval(
            () => store.heartbeat(runId, new Date()).catch((e) => log.error({ runId, err: errorMessage(e) }, 'falha no heartbeat')),
            heartbeatMs,
        )
        let outcome
        try {
            const result = await exec({ runId, dryRun })
            await store.finishRun(runId, { status: 'completed', result })
            outcome = { runId, status: 'completed', dryRun, result }
        } catch (err) {
            log.error({ runId, err: errorMessage(err) }, 'execução falhou')
            await store.finishRun(runId, { status: 'failed', error: errorMessage(err) })
            outcome = { runId, status: 'failed', dryRun, error: errorMessage(err) }
        } finally {
            clearInterval(hb)
            await store.releaseLock(runId)
        }
        await notify(outcome)
    }

    /** Avisa a auditoria; falha aqui nunca derruba o worker. */
    async function notify(outcome) {
        try {
            await onFinished(outcome)
        } catch (err) {
            log.error({ runId: outcome?.runId, err: errorMessage(err) }, 'falha ao avisar o fim da execução')
        }
    }

    async function loop() {
        if (stopped) return
        try {
            await tick()
        } catch (err) {
            log.error({ workerId, err: errorMessage(err) }, 'falha no ciclo do worker')
        }
        if (!stopped) timer = setTimeout(loop, pollMs)
    }

    return {
        start: loop,
        tick,
        enqueueCron,
        get running() { return running },
        /** Encerramento: se havia execução, marca interrupted e libera a trava na hora (outro worker assume). */
        async stop() {
            stopped = true
            clearTimeout(timer)
            await cronTask?.stop()
            if (runningId) {
                await store.finishRun(runningId, { status: 'interrupted', error: 'worker encerrado durante a execução' })
                await store.releaseLock(runningId)
                await notify({ runId: runningId, status: 'interrupted', error: 'worker encerrado durante a execução' })
            }
            await store.gone(workerId)
        },
    }
}
