import { prisma } from '../../../prisma/client.js'
import { updateRotatorConfigSchema } from '../../../schemas/v1/rotator.schema.js'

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

/** patch já validado por updateRotatorConfigSchema. Os workers pegam a mudança no próximo ciclo. */
export async function updateConfig(patch) {
    await getConfig() // garante que a linha existe
    const data = { ...patch }
    if (patch.manualRotate) data.manualRotate = JSON.stringify(patch.manualRotate)
    return toApi(await prisma.rotatorConfig.update({ where: { id: 1 }, data }))
}
