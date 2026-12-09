import { prisma } from '../../../prisma/client.js'
import { getConfig } from './config.js'

const STALE_ERROR = 'worker parou de responder durante a execução'

/**
 * Fila do rotator no banco. Toda reivindicação é um updateMany condicional:
 * count 1 = ganhou; count 0 = outro worker chegou antes. Nada de "lê e depois escreve".
 */
export const store = {
    getConfig,

    /** false se o id já existe (ex.: cron-<minuto> já enfileirado por outro worker). */
    async enqueue({ id, source, requestedDryRun }) {
        const { count } = await prisma.rotatorRun.createMany({
            data: [{ id, source, status: 'queued', requestedDryRun }],
            skipDuplicates: true,
        })
        return count === 1
    },

    nextQueued() {
        return prisma.rotatorRun.findFirst({ where: { status: 'queued' }, orderBy: { queuedAt: 'asc' } })
    },

    /** Execuções cujo worker parou de dar sinal viram "interrupted". */
    /** Devolve os ids marcados, para a auditoria registrar cada um. */
    async recoverStale(cutoff) {
        const stale = await prisma.rotatorRun.findMany({ where: { status: 'running', heartbeatAt: { lt: cutoff } }, select: { id: true } })
        if (!stale.length) return []
        const ids = stale.map((r) => r.id)
        await prisma.rotatorRun.updateMany({
            where: { id: { in: ids }, status: 'running' },
            data: { status: 'interrupted', finishedAt: new Date(), error: STALE_ERROR },
        })
        return ids
    },

    async acquireLock(runId, now, cutoff) {
        await prisma.rotatorLock.createMany({ data: [{ id: 1 }], skipDuplicates: true })
        const { count } = await prisma.rotatorLock.updateMany({
            where: { id: 1, OR: [{ runId: null }, { heartbeatAt: null }, { heartbeatAt: { lt: cutoff } }] },
            data: { runId, heartbeatAt: now },
        })
        return count === 1
    },

    async releaseLock(runId) {
        await prisma.rotatorLock.updateMany({ where: { id: 1, runId }, data: { runId: null, heartbeatAt: null } })
    },

    async claimRun(runId, { dryRun, workerId, now }) {
        const { count } = await prisma.rotatorRun.updateMany({
            where: { id: runId, status: 'queued' },
            data: { status: 'running', dryRun, workerId, startedAt: now, heartbeatAt: now },
        })
        return count === 1
    },

    async heartbeat(runId, now) {
        await prisma.rotatorRun.updateMany({ where: { id: runId, status: 'running' }, data: { heartbeatAt: now } })
        await prisma.rotatorLock.updateMany({ where: { id: 1, runId }, data: { heartbeatAt: now } })
    },

    /** Só fecha se ainda estiver "running": um run já marcado interrupted não é sobrescrito. */
    async finishRun(runId, { status, result, error }) {
        await prisma.rotatorRun.updateMany({
            where: { id: runId, status: 'running' },
            data: {
                status,
                finishedAt: result ? new Date(result.finishedAt) : new Date(),
                error: error ?? null,
                ...(result && {
                    rotables: result.rotables,
                    expiredCount: result.expired.length,
                    deletedCount: result.deletedCount,
                    anchoredCount: result.anchored.length,
                    failureCount: result.failures.length,
                    result: JSON.stringify(result),
                }),
            },
        })
    },

    /** Presença do worker; aproveita para apagar workers sumidos há mais de 1 dia. */
    async seen({ id, masterDryRun, cronSchedule, now }) {
        const data = { lastSeenAt: now, masterDryRun, cronSchedule }
        await prisma.rotatorWorker.upsert({ where: { id }, create: { id, ...data }, update: data })
        await prisma.rotatorWorker.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - 86_400_000) } } })
    },

    async gone(id) {
        await prisma.rotatorWorker.deleteMany({ where: { id } })
    },
}
