import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// Pessoas por token; centrais por hash do token. Os serviços de cada rota são falsos: aqui só importa quem passa.
const db = vi.hoisted(() => ({ users: {}, svc: null }));
vi.mock("../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async ({ where }) => db.users[where.token] ?? null), findMany: vi.fn(async () => []) },
    serviceAccount: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async ({ where }) => (db.svc && where.tokenHash === db.svc.tokenHash ? db.svc : null)),
      update: vi.fn(async () => ({})),
      create: vi.fn(async ({ data }) => ({ id: 1, ...data })),
    },
  },
}));
vi.mock("../services/v1/rotator/index.js", () => ({
  getConfig: vi.fn(async () => ({})), updateConfig: vi.fn(async () => ({})), getStatus: vi.fn(async () => ({ workers: [] })),
  listRuns: vi.fn(async () => ({ data: [] })), getRun: vi.fn(async () => null), enqueueRun: vi.fn(async () => ({ accepted: true, runId: "r" })),
}));
vi.mock("../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}), listAudit: vi.fn(async () => ({ data: [], nextCursor: null })) }));
vi.mock("../services/v1/upload.service.js", () => ({ testUpload: vi.fn(async (stream) => { stream.on("error", () => {}); stream.destroy(); return { id: "f" }; }) }));

import { buildApp } from "../../test/helpers/build-app.js";
import { buildMultipart } from "../../test/helpers/multipart.js";
import { audit } from "../services/v1/audit/index.js";
import { generateServiceToken } from "../services/v1/service-accounts/token.js";

const SECRET = "test-secret";
let app;
const person = (username, permissions, role = "user") => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: Object.keys(db.users).length + 1, username, role, permissions, root_path: null };
  return { authorization: `Bearer ${t}` };
};
const call = (method, url, headers, payload) => app.inject({ method, url, headers, payload });
const upload = (headers) => {
  const p = buildMultipart([{ type: "field", name: "path", value: "/x" }, { type: "file", name: "file", filename: "b.tgz", value: "abc" }]);
  return app.inject({ method: "POST", url: "/v1/upload", headers: { ...headers, "content-type": p.contentType }, payload: p.body });
};

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  app = await buildApp();
});
beforeEach(() => audit.mockClear());

describe("rotas checam permissões", () => {
  it("só ver o painel: lê, mas não opera, não configura e não vê auditoria", async () => {
    const h = person("ver", ["panel.view"]);
    expect((await call("GET", "/v1/rotator/status", h)).statusCode).toBe(200);
    expect((await call("GET", "/v1/service-accounts", h)).statusCode).toBe(200);
    expect((await call("PATCH", "/v1/rotator/config", h, { rotatePeriodDays: 30 })).statusCode).toBe(403);
    expect((await call("POST", "/v1/rotator/runs", h)).statusCode).toBe(403);
    expect((await call("POST", "/v1/service-accounts", h, { name: "abc-1", root_path: "c/abc" })).statusCode).toBe(403);
    expect((await call("GET", "/v1/audit", h)).statusCode).toBe(403);
  });
  it("ver auditoria libera a auditoria", async () => {
    expect((await call("GET", "/v1/audit", person("aud", ["panel.view", "panel.audit"]))).statusCode).toBe(200);
  });
  it("listar usuários não libera criar", async () => {
    const h = person("lista", ["users.list"]);
    expect((await call("GET", "/v1/users", h)).statusCode).toBe(200);
    expect((await call("POST", "/v1/users/register", h, { username: "zz", password: "segredo1" })).statusCode).toBe(403);
  });
  it("admin pelo preset continua passando", async () => {
    const h = person("adm", null, "admin");
    expect((await call("GET", "/v1/audit", h)).statusCode).toBe(200);
    expect((await call("POST", "/v1/rotator/runs", h)).statusCode).not.toBe(403);
  });
});

describe("upload e permissão", () => {
  it("central antiga (papel user, sem lista) continua subindo", async () => {
    expect((await upload(person("central", null))).statusCode).toBe(200);
  });
  it("pessoa sem upload: 403 e auditoria", async () => {
    expect((await upload(person("nada", []))).statusCode).toBe(403);
    expect(audit.mock.calls.map((c) => c[0]).find((e) => e.action === "upload")).toMatchObject({ actor: "nada", ok: false, details: { reason: "no_permission" } });
  });
  it("conta de serviço não passa pela checagem de permissão", async () => {
    const { token, hash, prefix } = generateServiceToken();
    db.svc = { id: 9, name: "c-1", root_path: "clientes/c-1", tokenHash: hash, tokenPrefix: prefix, revokedAt: null };
    expect((await upload({ authorization: `Bearer ${token}` })).statusCode).toBe(200);
  });
});
