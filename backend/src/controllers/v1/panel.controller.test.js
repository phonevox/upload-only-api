import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const db = vi.hoisted(() => ({ users: [], sessions: [] }));
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }) => db.users.find((u) => (where.id && u.id === where.id) || (where.username && u.username === where.username) || (where.token && u.token === where.token)) ?? null),
      update: vi.fn(async ({ where, data }) => Object.assign(db.users.find((u) => u.username === where.username), data)),
    },
    userPreference: { findUnique: vi.fn(async () => null) },
    panelSession: {
      create: vi.fn(async ({ data }) => { const r = { id: db.sessions.length + 1, ...data }; db.sessions.push(r); return r; }),
      findUnique: vi.fn(async ({ where }) => db.sessions.find((r) => r.tokenHash === where.tokenHash) ?? null),
      update: vi.fn(async ({ where, data }) => Object.assign(db.sessions.find((r) => r.id === where.id), data)),
      delete: vi.fn(async ({ where }) => { db.sessions = db.sessions.filter((r) => r.id !== where.id); }),
      deleteMany: vi.fn(async ({ where }) => { db.sessions = db.sessions.filter((r) => r.tokenHash !== where.tokenHash); return { count: 1 }; }),
    },
  },
}));
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
import { generateHash } from "../../utils/bcrypt/index.js";

let app;
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);
const login = (username, password) => app.inject({ method: "POST", url: "/v1/panel/login", payload: { username, password } });
const me = (token) => app.inject({ method: "GET", url: "/v1/users/me", headers: { authorization: `Bearer ${token}` } });

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret";
  app = await buildApp();
  db.users = [{ id: 1, username: "ana", role: "admin", permissions: null, password: await generateHash("segredo1"), token: "token-da-central", root_path: null, email: null }];
});
beforeEach(() => { db.sessions = []; audit.mockClear(); });

describe("login do painel", () => {
  it("cria sessão sem mexer no token de API (a central continua valendo)", async () => {
    const res = await login("ana", "segredo1");
    expect(res.statusCode).toBe(200);
    expect(res.json().token).toMatch(/^uoe_ses_/);
    expect(db.users[0].token).toBe("token-da-central");
    expect(audited("auth.login")[0]).toMatchObject({ actor: "ana", ok: true, details: { panel: true } });
    expect((await me(res.json().token)).json()).toMatchObject({ username: "ana", permissions: expect.any(Array) });
  });
  it("senha errada é 401", async () => {
    expect((await login("ana", "errada11")).statusCode).toBe(401);
  });
  it("sessão parada há mais de 12h: 401 com código e auditoria", async () => {
    const { token } = (await login("ana", "segredo1")).json();
    db.sessions[0].lastSeenAt = new Date(Date.now() - 13 * 3600_000);
    const res = await me(token);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: "session_expired" });
    expect(audited("auth.session_expired")[0]).toMatchObject({ actor: "ana", ok: true, details: { reason: "idle" } });
  });
  it("sair apaga a sessão no servidor", async () => {
    const { token } = (await login("ana", "segredo1")).json();
    expect((await app.inject({ method: "POST", url: "/v1/panel/logout", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(204);
    expect(db.sessions).toHaveLength(0);
    expect((await me(token)).statusCode).toBe(401);
    expect(audited("auth.logout")[0]).toMatchObject({ actor: "ana", ok: true });
  });
});
