import { hostname } from 'node:os'
import { logging } from './utils/logging/index.js'
import { store } from './services/v1/rotator/store.js'
import { createWorker } from './services/v1/rotator/worker.js'
import { DiscordWebhookNotifier } from './services/v1/rotator/discord.js'
import { GoogleDriveGateway } from './services/v1/rotator/drive.js'
import { runRotation } from './services/v1/rotator/run.js'

/** Sobe o worker do rotator. Devolve o worker (para stop() no encerramento). */
export function startWorker() {
    const logger = logging.getLogger(`${process.env.LOGGING_BASE_NAME}.worker`)
    // O rotator loga no formato (obj, msg); o logger do projeto recebe string.
    const fmt = (obj, msg) => (obj && Object.keys(obj).length ? `${msg} ${JSON.stringify(obj)}` : msg)
    const log = {
        info: (obj, msg) => logger.info(fmt(obj, msg)),
        warn: (obj, msg) => logger.warn(fmt(obj, msg)),
        error: (obj, msg) => logger.error(fmt(obj, msg)),
    }

    // Só "false" explícito libera a exclusão. Vale o env do WORKER: a API não consegue mudar isso.
    const masterDryRun = process.env.ROTATOR_DRY_RUN !== 'false'
    const timezone = process.env.ROTATOR_TIMEZONE || 'America/Sao_Paulo'
    const serviceName = process.env.ROTATOR_SERVICE_NAME || 'pbackup file rotator'
    const notifier = new DiscordWebhookNotifier(process.env.ROTATOR_DISCORD_WEBHOOK_URL, log)

    const worker = createWorker({
        store,
        log,
        workerId: `${hostname()}:${process.pid}`,
        masterDryRun,
        timezone,
        // Config lida do banco a cada execução: mudanças valem já na próxima.
        exec: async (opts) => {
            const c = await store.getConfig()
            if (!c.clientsFolderId) throw new Error('clientsFolderId não configurado (PATCH /v1/rotator/config)')
            return runRotation(
                {
                    drive: GoogleDriveGateway.fromEnv(),
                    notifier,
                    log,
                    serviceName,
                    timezone,
                    targets: {
                        clientsFolderId: c.clientsFolderId,
                        configurationFolderName: c.configurationFolderName,
                        manual: c.manualRotate,
                        rotatePeriodDays: c.rotatePeriodDays,
                        keepLastFile: c.keepLastFile,
                        concurrency: c.concurrency,
                    },
                },
                opts,
            )
        },
    })
    if (masterDryRun) log.warn({}, 'ROTATOR_DRY_RUN ativo: nenhum arquivo será apagado por este worker')
    worker.start()
    return worker
}
