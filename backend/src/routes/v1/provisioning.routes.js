import {
    listProvisioningKeys, createProvisioningKey, updateProvisioningKey, revokeProvisioningKey, deleteProvisioningKey, provisionCentral,
} from "../../controllers/v1/provisioning.controller.js";
import { requireAuth, requirePermission, requireProvisioner } from "../../middlewares/auth.js";

// Chaves de provisionamento: ver exige panel.view; criar/revogar/apagar exige panel.operate
// (o mesmo de criar centrais no painel: a chave só faz isso).
export default async function provisioningRoutes(fastify) {
    const view = [requireAuth, requirePermission('panel.view')];
    const operate = [requireAuth, requirePermission('panel.operate')];
    fastify.get('/provisioning-keys', { onRequest: view, handler: listProvisioningKeys })
    fastify.post('/provisioning-keys', { onRequest: operate, handler: createProvisioningKey })
    fastify.patch('/provisioning-keys/:id', { onRequest: operate, handler: updateProvisioningKey })
    fastify.post('/provisioning-keys/:id/revoke', { onRequest: operate, handler: revokeProvisioningKey })
    fastify.delete('/provisioning-keys/:id', { onRequest: operate, handler: deleteProvisioningKey })

    // pública no nginx (como o upload): a central chama daqui, com a chave
    fastify.post('/provision/centrals', { onRequest: [requireProvisioner], handler: provisionCentral })
}
