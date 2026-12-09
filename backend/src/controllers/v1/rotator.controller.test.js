import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// Banco em memória: usuários (por token), a config do rotator, execuções e workers.
const db = vi.hoisted(() => ({ users: {}, config: null, runs: [], workers: [] }));
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async ({ where }) => db.users[where.token] ?? null) },
    rotatorConfig: {
      findUnique: vi.fn(async () => db.config),
      // como o Prisma real: campo undefined não sobrescreve o default
      upsert: vi.fn(async ({ create }) => (db.config ??= { ...defaults(), ...JSON.parse(JSON.stringify(create)) })),
      update: vi.fn(async ({ data }) => (db.config = { ...db.config, ...data })),
    },
    rotatorRun: {
      // ponytail: o mock só entende os filtros usados aqui (status in / notIn / id)
      findFirst: vi.fn(async ({ where } = {}) => byNewest(db.runs.filter((r) => matches(r, where)))[0] ?? null),
      findMany: vi.fn(async ({ where } = {}) => byNewest(db.runs.filter((r) => matches(r, where)))),
      findUnique: vi.fn(async ({ where }) => db.runs.find((r) => r.id === where.id) ?? null),
      create: vi.fn(async ({ data }) => { const r = { ...data, queuedAt: new Date() }; db.runs.push(r); return r; }),
    },
    rotatorWorker: { findMany: vi.fn(async () => db.workers) },
  },
}));
const defaults = () => ({
  id: 1, schedulerEnabled: false, cronSchedule: "30 7 * * *", rotatePeriodDays: 7, keepLastFile: true,
  clientsFolderId: null, configurationFolderName: "configuration", manualRotate: "[]", concurrency: 5,
});
const byNewest = (rows) => [...rows].sort((a, b) => b.queuedAt - a.queuedAt);
const matches = (r, where = {}) =>
  (!where.status?.in || where.status.in.includes(r.status)) && (!where.status?.notIn || !where.status.notIn.includes(r.status));

vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);

const SECRET = "test-secret";
let app, admin, user;
const token = (username, role) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role };
  return { authorization: `Bearer ${t}` };
};

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  admin = token("boss", "admin");
  user = token("joe", "user");
  app = await buildApp();
});

describe("/v1/rotator", () => {
  it("exige login e papel admin", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/rotator/config" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/rotator/config", headers: user })).statusCode).toBe(403);
  });

  it("GET config cria a linha padrão; PATCH valida e salva", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/rotator/config", headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ rotatePeriodDays: 7, manualRotate: [], clientsFolderId: null });

    const bad = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { cronSchedule: "nope" } });
    expect(bad.statusCode).toBe(400);
    // dry-run não é configurável pela API
    const unknown = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { dryRun: false } });
    expect(unknown.statusCode).toBe(400);

    const ok = await app.inject({
      method: "PATCH", url: "/v1/rotator/config", headers: admin,
      payload: { clientsFolderId: "clients-folder-id", manualRotate: [{ id: "manual-folder-1", name: "Manual" }] },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ clientsFolderId: "clients-folder-id", manualRotate: [{ id: "manual-folder-1", name: "Manual" }] });
  });

  it("PATCH config aceita keepLastFile booleano e recusa outro tipo", async () => {
    const ok = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { keepLastFile: false } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ keepLastFile: false });
    const bad = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { keepLastFile: "nao" } });
    expect(bad.statusCode).toBe(400);
  });

  it("POST runs enfileira (202), recusa outra pendente (409) e aparece no status/histórico", async () => {
    db.workers = [{ id: "host:1", masterDryRun: true, lastSeenAt: new Date() }];
    const res = await app.inject({ method: "POST", url: "/v1/rotator/runs?dryRun=true", headers: admin });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ status: "queued", workersOnline: 1 });
    const runId = res.json().runId;
    expect(db.runs[0]).toMatchObject({ id: runId, requestedDryRun: true, status: "queued" });

    const again = await app.inject({ method: "POST", url: "/v1/rotator/runs", headers: admin });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ runId, status: "queued" });

    const status = (await app.inject({ method: "GET", url: "/v1/rotator/status", headers: admin })).json();
    expect(status).toMatchObject({ running: null, lastRun: null, workers: [{ id: "host:1" }] });
    expect(status.queued.map((r) => r.id)).toEqual([runId]);

    db.runs[0].status = "completed";
    db.runs[0].result = JSON.stringify({ deletedCount: 0 });
    const last = await app.inject({ method: "GET", url: "/v1/rotator/runs/last", headers: admin });
    expect(last.json()).toMatchObject({ id: runId, status: "completed", result: { deletedCount: 0 } });

    expect((await app.inject({ method: "GET", url: "/v1/rotator/runs?limit=5", headers: admin })).json().data).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: "/v1/rotator/runs?limit=999", headers: admin })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: "/v1/rotator/runs/nope", headers: admin })).statusCode).toBe(404);
  });
});

describe("auditoria de retenção e rotator", () => {
  beforeEach(() => audit.mockClear());
  it("mudar a retenção grava antes e depois", async () => {
    await app.inject({ method: "GET", url: "/v1/rotator/config", headers: admin });
    const before = db.config.rotatePeriodDays;
    await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { rotatePeriodDays: before + 7 } });
    expect(audited("retention.update")[0]).toMatchObject({ actor: "boss", ok: true, details: { changes: { rotatePeriodDays: { from: before, to: before + 7 } } } });
  });
  it("pedir execução grava o pedido; repetido entra como falha", async () => {
    db.runs = [];
    await app.inject({ method: "POST", url: "/v1/rotator/runs?dryRun=true", headers: admin });
    await app.inject({ method: "POST", url: "/v1/rotator/runs", headers: admin });
    const [first, second] = audited("rotator.request");
    expect(first).toMatchObject({ actor: "boss", ok: true, details: { dryRun: true } });
    expect(second).toMatchObject({ ok: false, details: { reason: "already_pending" } });
  });
});

describe("pasta de clientes opcional", () => {
  it("dá para apagar o ID da pasta de clientes", async () => {
    const res = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { clientsFolderId: null } });
    expect(res.statusCode).toBe(200);
  });
});
