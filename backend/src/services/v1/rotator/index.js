import { randomUUID } from 'node:crypto'
import { prisma } from '../../../prisma/client.js'

export { getConfig, updateConfig } from './config.js'

/** Worker sem sinal há mais que isso é considerado offline (poll padrão: 5s). */
const WORKER_ONLINE_MS = 30_000

// colunas de resumo (sem o JSON pesado)
const SUMMARY = {
    id: true, source: true, status: true, requestedDryRun: true, dryRun: true, workerId: true,
    queuedAt: true, startedAt: true, finishedAt: true, heartbeatAt: true,
    rotables: true, expiredCount: true, deletedCount: true, anchoredCount: true, failureCount: true, error: true,
}

const onlineWorkers = () => prisma.rotatorWorker.findMany({
    where: { lastSeenAt: { gte: new Date(Date.now() - WORKER_ONLINE_MS) } },
    orderBy: { startedAt: 'asc' },
})

/**
 * Enfileira uma execução manual. Recusa se já houver uma na fila ou rodando.
 * O dry-run efetivo é decidido pelo worker; aqui só se registra o pedido.
 * ponytail: duas requisições simultâneas podem enfileirar 2 execuções; elas rodam em sequência, sem dano.
 */
export async function enqueueRun({ requestedDryRun }) {
    const pending = await prisma.rotatorRun.findFirst({ where: { status: { in: ['queued', 'running'] } }, select: { id: true, status: true } })
    if (pending) return { accepted: false, runId: pending.id, status: pending.status }

    const run = await prisma.rotatorRun.create({ data: { id: randomUUID(), source: 'http', status: 'queued', requestedDryRun } })
    return { accepted: true, runId: run.id, workersOnline: (await onlineWorkers()).length }
}

export function listRuns({ limit = 20, offset = 0 } = {}) {
    return prisma.rotatorRun.findMany({ select: SUMMARY, orderBy: { queuedAt: 'desc' }, take: limit, skip: offset })
}

/** Execução completa; id 'last' = a mais recente. */
export async function getRun(id) {
    const row = id === 'last'
        ? await prisma.rotatorRun.findFirst({ orderBy: { queuedAt: 'desc' } })
        : await prisma.rotatorRun.findUnique({ where: { id } })
    return row && { ...row, result: row.result ? JSON.parse(row.result) : null }
}

export async function getStatus() {
    const [workers, active, lastRun] = await Promise.all([
        onlineWorkers(),
        prisma.rotatorRun.findMany({ where: { status: { in: ['queued', 'running'] } }, select: SUMMARY, orderBy: { queuedAt: 'asc' } }),
        prisma.rotatorRun.findFirst({ where: { status: { notIn: ['queued', 'running'] } }, select: SUMMARY, orderBy: { queuedAt: 'desc' } }),
    ])
    return {
        workers,
        running: active.find((r) => r.status === 'running') ?? null,
        queued: active.filter((r) => r.status === 'queued'),
        lastRun,
    }
}
