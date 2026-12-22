import fastify from "../../src/utils/config/index.js";
import uploadRoutes from "../../src/routes/v1/upload.routes.js";
import rotatorRoutes from "../../src/routes/v1/rotator.routes.js";
import userRoutes from "../../src/routes/v1/users.routes.js";
import serviceAccountRoutes from "../../src/routes/v1/service-accounts.routes.js";
import auditRoutes from "../../src/routes/v1/audit.routes.js";
import panelRoutes from "../../src/routes/v1/panel.routes.js";
import provisioningRoutes from "../../src/routes/v1/provisioning.routes.js";
import alertRoutes from "../../src/routes/v1/alerts.routes.js"
import aegisRoutes from "../../src/routes/v1/aegis.routes.js";

let registered = false;

export async function buildApp() {
  if (!registered) {
    await fastify.register(uploadRoutes, { prefix: "/v1" });
    await fastify.register(rotatorRoutes, { prefix: "/v1" });
    await fastify.register(userRoutes, { prefix: "/v1" });
    await fastify.register(serviceAccountRoutes, { prefix: "/v1" });
    await fastify.register(auditRoutes, { prefix: "/v1" });
    await fastify.register(panelRoutes, { prefix: "/v1" });
    await fastify.register(provisioningRoutes, { prefix: "/v1" });
    await fastify.register(alertRoutes, { prefix: "/v1" });
    await fastify.register(aegisRoutes, { prefix: "/v1" });
    registered = true;
  }
  await fastify.ready();
  return fastify;
}
