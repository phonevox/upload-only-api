import cron from 'node-cron'
import { prisma } from '../../../prisma/client.js'
import { logging } from '../../../utils/logging/index.js'
import { updateRotatorConfigSchema } from '../../../schemas/v1/rotator.schema.js'
import { DiscordWebhookNotifier } from './discord.js'
import { GoogleDriveGateway } from './drive.js'
import { runRotation } from './run.js'
import { RunManager } from './runner.js'

// Só "false" explícito libera a exclusão. Fica no env de propósito: nada na API consegue mudar isso.
export const isMasterDryRun = () => process.env.ROTATOR_DRY_RUN !== 'false'
const timezone = () => process.env.ROTATOR_TIMEZONE || 'America/Sao_Paulo'

let log
function getLog() {
    if (log) return log
    const logger = logging.getLogger(`${process.env.LOGGING_BASE_NAME}.rotator`)
    // O rotator loga no formato (obj, msg); o logger do projeto recebe string.
    const fmt = (obj, msg) => (obj && Object.keys(obj).length ? `${msg} ${JSON.stringify(obj)}` : msg)
    log = {
        info: (obj, msg) => logger.info(fmt(obj, msg)),
        warn: (obj, msg) => logger.warn(fmt(obj, msg)),
        error: (obj, msg) => logger.error(fmt(obj, msg)),
    }
    return log
}

const toApi = (row) => ({ ...row, id: undefined, manualRotate: JSON.parse(row.manualRotate) })

/** Lê a config; na primeira vez cria a linha, aproveitando ROTATOR_CLIENTS_FOLDER_ID/ROTATOR_MANUAL_ROTATE do env. */
export async function getConfig() {
    const existing = await prisma.rotatorConfig.findUnique({ where: { id: 1 } })
    if (existing) return toApi(existing)

    const initial = updateRotatorConfigSchema.parse({
        clientsFolderId: process.env.ROTATOR_CLIENTS_FOLDER_ID || undefined,
        manualRotate: JSON.parse(process.env.ROTATOR_MANUAL_ROTATE || '[]'),
    })
    const row = await prisma.rotatorConfig.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1, ...initial, manualRotate: JSON.stringify(initial.manualRotate) },
    })
    return toApi(row)
}

/** patch já validado por updateRotatorConfigSchema. Reagenda o cron com os novos valores. */
export async function updateConfig(patch) {
    await getConfig() // garante que a linha existe
    const data = { ...patch }
    if (patch.manualRotate) data.manualRotate = JSON.stringify(patch.manualRotate)
    const row = await prisma.rotatorConfig.update({ where: { id: 1 }, data })
    await startScheduler()
    return toApi(row)
}

let manager
export function getManager() {
    if (manager) return manager
    const notifier = new DiscordWebhookNotifier(process.env.ROTATOR_DISCORD_WEBHOOK_URL, getLog())
    manager = new RunManager(
        async (opts) => {
            // Config lida do banco a cada execução: mudanças valem já na próxima.
            const c = await getConfig()
            if (!c.clientsFolderId) throw new Error('clientsFolderId não configurado (PATCH /v1/rotator/config)')
            return runRotation(
                {
                    drive: GoogleDriveGateway.fromEnv(),
                    notifier,
                    log: getLog(),
                    serviceName: process.env.ROTATOR_SERVICE_NAME || 'pbackup file rotator',
                    timezone: timezone(),
                    targets: {
                        clientsFolderId: c.clientsFolderId,
                        configurationFolderName: c.configurationFolderName,
                        manual: c.manualRotate,
                        rotatePeriodDays: c.rotatePeriodDays,
                        concurrency: c.concurrency,
                    },
                },
                opts,
            )
        },
        isMasterDryRun(),
        getLog(),
        saveRun,
    )
    return manager
}

/** RunRecord do RunManager -> linha de RotatorRun. */
async function saveRun(r) {
    const res = r.result
    const data = {
        source: r.source,
        status: r.status,
        dryRun: r.dryRun,
        startedAt: new Date(r.startedAt),
        finishedAt: r.finishedAt ? new Date(r.finishedAt) : null,
        error: r.error ?? null,
        ...(res && {
            rotables: res.rotables,
            expiredCount: res.expired.length,
            deletedCount: res.deletedCount,
            anchoredCount: res.anchored.length,
            failureCount: res.failures.length,
            result: JSON.stringify(res),
        }),
    }
    await prisma.rotatorRun.upsert({ where: { id: r.runId }, create: { id: r.runId, ...data }, update: data })
}

// colunas de resumo (sem o JSON pesado)
const SUMMARY = { id: true, source: true, status: true, dryRun: true, startedAt: true, finishedAt: true, rotables: true, expiredCount: true, deletedCount: true, anchoredCount: true, failureCount: true, error: true }

export function listRuns({ limit = 20, offset = 0 } = {}) {
    return prisma.rotatorRun.findMany({ select: SUMMARY, orderBy: { startedAt: 'desc' }, take: limit, skip: offset })
}

/** Execução completa; id 'last' = a mais recente. */
export async function getRun(id) {
    const row = id === 'last'
        ? await prisma.rotatorRun.findFirst({ orderBy: { startedAt: 'desc' } })
        : await prisma.rotatorRun.findUnique({ where: { id } })
    return row && { ...row, result: row.result ? JSON.parse(row.result) : null }
}

/** No boot: execuções que ficaram "running" (processo morreu no meio) viram "interrupted". */
export async function markInterruptedRuns() {
    const { count } = await prisma.rotatorRun.updateMany({
        where: { status: 'running' },
        data: { status: 'interrupted', error: 'processo encerrado durante a execução' },
    })
    if (count) getLog().warn({ count }, 'execuções interrompidas marcadas')
}

let task
/** (Re)cria o agendamento a partir da config do banco. Chamado no boot e a cada PATCH da config. */
export async function startScheduler() {
    await task?.stop()
    task = undefined
    const c = await getConfig()
    if (!c.schedulerEnabled) return getLog().info({}, 'agendador do rotator desativado')
    if (!c.clientsFolderId) return getLog().warn({}, 'clientsFolderId não configurado; agendador do rotator não iniciado')

    task = cron.schedule(c.cronSchedule, () => void getManager().start('cron'), { timezone: timezone() })
    getLog().info({ cron: c.cronSchedule, timezone: timezone(), dryRun: isMasterDryRun() }, 'agendador do rotator ativo')
}

export async function getStatus() {
    const current = getManager().current
    const lastRun = await prisma.rotatorRun.findFirst({ where: { status: { not: 'running' } }, select: SUMMARY, orderBy: { startedAt: 'desc' } })
    return {
        masterDryRun: isMasterDryRun(),
        scheduled: !!task,
        running: current ? { runId: current.runId, startedAt: current.startedAt } : null,
        lastRun,
    }
}
