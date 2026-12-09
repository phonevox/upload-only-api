import { describe, it, expect, vi, beforeAll } from "vitest";
import jwt from "jsonwebtoken";

// Banco em memória: usuários (por token) + a linha única de config do rotator.
const db = vi.hoisted(() => ({ users: {}, config: null, runs: {} }));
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
      upsert: vi.fn(async ({ where, create, update }) =>
        (db.runs[where.id] = db.runs[where.id] ? { ...db.runs[where.id], ...update } : { ...create })),
      findUnique: vi.fn(async ({ where }) => db.runs[where.id] ?? null),
      // ponytail: mock ignora where/select; só ordena por startedAt
      findMany: vi.fn(async () => Object.values(db.runs).sort((a, b) => b.startedAt - a.startedAt)),
      findFirst: vi.fn(async () => Object.values(db.runs).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null),
    },
  },
}));
const defaults = () => ({
  id: 1, schedulerEnabled: false, cronSchedule: "30 7 * * *", rotatePeriodDays: 7,
  clientsFolderId: null, configurationFolderName: "configuration", manualRotate: "[]", concurrency: 5,
});

// Drive falso: 1 cliente com 1 backup vencido e 1 recente.
const deleted = vi.hoisted(() => []);
// trava: segura a execução até o teste liberar (pra testar o 409)
const gate = vi.hoisted(() => { let open; const p = new Promise((r) => (open = r)); return { p, open }; });
vi.mock("../../services/v1/rotator/drive.js", () => ({
  GoogleDriveGateway: {
    fromEnv: () => ({
      listSubfolders: async (id) => (await gate.p,
        id === "clients-folder-id" ? [{ id: "acme", name: "acme" }] : [{ id: "acme-config", name: "configuration" }]),
      listFiles: async () => [
        { id: "old", name: "old.json", createdTime: "2000-01-01T00:00:00Z" },
        { id: "new", name: "new.json", createdTime: new Date().toISOString() },
      ],
      deleteFile: async (id) => void deleted.push(id),
    }),
  },
}));

import { buildApp } from "../../../test/helpers/build-app.js";
import { getManager } from "../../services/v1/rotator/index.js";

const SECRET = "test-secret";
let app;
const token = (username, role) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role };
  return { authorization: `Bearer ${t}` };
};
let admin, user;

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  delete process.env.ROTATOR_DRY_RUN; // padrão: dry-run mestre ligado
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
    const unknown = await app.inject({ method: "PATCH", url: "/v1/rotator/config", headers: admin, payload: { dryRun: false } });
    expect(unknown.statusCode).toBe(400);

    const ok = await app.inject({
      method: "PATCH", url: "/v1/rotator/config", headers: admin,
      payload: { clientsFolderId: "clients-folder-id", manualRotate: [{ id: "manual-folder-1", name: "Manual" }] },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ clientsFolderId: "clients-folder-id", manualRotate: [{ id: "manual-folder-1", name: "Manual" }] });
  });

  it("POST runs roda em dry-run (mestre ligado), bloqueia concorrente e expõe o resultado", async () => {
    const res = await app.inject({ method: "POST", url: "/v1/rotator/runs", headers: admin });
    expect(res.statusCode).toBe(202);
    expect(res.json().dryRun).toBe(true);
    expect((await app.inject({ method: "POST", url: "/v1/rotator/runs", headers: admin })).statusCode).toBe(409);
    gate.open();

    await vi.waitFor(() => expect(getManager().running).toBe(false));
    const last = await app.inject({ method: "GET", url: "/v1/rotator/runs/last", headers: admin });
    expect(last.json()).toMatchObject({ id: res.json().runId, status: "completed", expiredCount: 2, result: { dryRun: true, deletedCount: 0 } });
    // pasta automática + a manual cadastrada no PATCH acima, cada uma com 1 vencido
    expect(last.json().result.expired.map((e) => e.folder).sort()).toEqual(["Manual", "acme/configuration"]);
    expect(deleted).toEqual([]);

    const status = await app.inject({ method: "GET", url: "/v1/rotator/status", headers: admin });
    expect(status.json()).toMatchObject({ masterDryRun: true, running: null, lastRun: { status: "completed" } });

    const list = await app.inject({ method: "GET", url: "/v1/rotator/runs?limit=5", headers: admin });
    expect(list.json().data).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: "/v1/rotator/runs?limit=999", headers: admin })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: "/v1/rotator/runs/nope", headers: admin })).statusCode).toBe(404);
  });
});
