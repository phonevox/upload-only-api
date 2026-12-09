import { registerUser, loginUser, updateUser, deleteUser, listUsers, getMe, putMyAppearance, deleteMyAppearance } from "../../controllers/v1/users.controller.js";
import { requireAuth, requirePermission } from "../../middlewares/auth.js";

export default async function userRoutes(fastify, opts) {
    fastify.get('/users', {
        onRequest: [requireAuth, requirePermission('users.list')],
        handler: listUsers
    })

    fastify.get('/users/me', { onRequest: [requireAuth], handler: getMe })
    fastify.put('/users/me/appearance', { onRequest: [requireAuth], handler: putMyAppearance })
    fastify.delete('/users/me/appearance', { onRequest: [requireAuth], handler: deleteMyAppearance })

    fastify.post('/users/login', loginUser)

    fastify.post('/users/register', {
        onRequest: [requireAuth, requirePermission('users.create')],
        handler: registerUser
    })

    fastify.patch('/users/:username', {
        onRequest: [requireAuth, requirePermission('users.edit') ],
        handler: updateUser
    })
    fastify.delete('/users/:username', {
        onRequest: [requireAuth, requirePermission('users.delete') ],
        handler: deleteUser
    })
}
