import { aegisWebhook } from '../../controllers/v1/aegis.controller.js';

// Avisos do Aegis (webhooks). A assinatura é conferida sobre o corpo como chegou: este escopo não converte o JSON.
export default async function aegisRoutes(fastify) {
    fastify.removeContentTypeParser('application/json')
    fastify.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 64 * 1024 }, (req, body, done) => done(null, body))
    fastify.post('/aegis/webhook', aegisWebhook)
}
