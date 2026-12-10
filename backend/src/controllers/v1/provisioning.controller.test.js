import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// banco em memória: chaves de provisionamento e centrais (vi.hoisted: o vi.mock sobe para o topo)
const { db, table } = vi.hoisted(() => {
  const db = { users: {}, keys: [], accounts: [], nextId: 1 };
  const finder = (rows) => (where) => rows().find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null;
  const notFound = () => Object.assign(new Error("not found"), { code: "P2025" });
  const table = (get, set, defaults) => ({
    findMany: async () => [...get()],
    findUnique: async ({ where }) => finder(get)(where),
    create: async ({ data }) => {
      if (get().some((r) => r.name === data.name)) throw Object.assign(new Error("unique"), { code: "P2002" });
      const row = { id: db.nextId++, createdAt: new Date(), ...defaults, ...data };
      set([...get(), row]);
      return row;
    },
    update: async ({ where, data }) => {
      const row = finder(get)(where);
      if (!row) throw notFound();
      if (data.name && get().some((r) => r !== row && r.name === data.name)) throw Object.assign(new Error("unique"), { code: "P2002" });
      return Object.assign(row, data);
    },
    delete: async ({ where }) => {
      const row = finder(get)(where);
      if (!row) throw notFound();
      set(get().filter((r) => r !== row));
      return row;
    },
  });
  return { db, table };
});

vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: async ({ where }) => db.users[where.token] ?? null },
    provisioningKey: table(() => db.keys, (v) => (db.keys = v), { description: null, lastUsedAt: null, revokedAt: null }),
    serviceAccount: table(() => db.accounts, (v) => (db.accounts = v), { description: null, displayName: null, lastUsedAt: null, revokedAt: null }),
  },
}));
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
import { generateServiceToken } from "../../services/v1/service-accounts/token.js";
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);

const SECRET = "test-secret";
let app, admin, viewer;
const person = (username, role, permissions) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role, permissions };
  return { authorization: `Bearer ${t}` };
};
const keys = (method, url, headers, payload) => app.inject({ method, url: `/v1/provisioning-keys${url}`, headers, payload });
const provision = (bearer, payload = { name: "123-456-acme", root_path: "clientes/123-456-acme" }) =>
  app.inject({ method: "POST", url: "/v1/provision/centrals", headers: bearer ? { authorization: `Bearer ${bearer}` } : {}, payload });
const newKey = async (name = "tecnicos") => (await keys("POST", "", admin, { name })).json();

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  admin = person("boss", "admin");
  viewer = person("olho", "user", ["upload", "panel.view"]);
  app = await buildApp();
});
beforeEach(() => {
  db.keys = [];
  db.accounts = [];
  db.nextId = 1;
  audit.mockClear();
});

describe("/v1/provisioning-keys (painel)", () => {
  it("cria a chave, devolve o token uma vez e guarda só o hash", async () => {
    const res = await keys("POST", "", admin, { name: "tecnicos", description: "instalação de centrais" });
    expect(res.statusCode).toBe(201);
    const { key, token } = res.json();
    expect(token).toMatch(/^uoe_prv_[A-Za-z0-9_-]{43}$/);
    expect(key).not.toHaveProperty("tokenHash");
    expect(key).toMatchObject({ name: "tecnicos", createdBy: "boss", tokenPrefix: token.slice(8, 16) });
    expect(db.keys[0].tokenHash).not.toContain(token);
    expect(audited("service.key.create")[0]).toMatchObject({ actor: "boss", target: "tecnicos", ok: true });
  });

  it("lista sem o hash; ver exige panel.view, mexer exige panel.operate", async () => {
    await newKey();
    const list = await keys("GET", "", viewer);
    expect(list.statusCode).toBe(200);
    expect(list.json().data[0]).not.toHaveProperty("tokenHash");
    expect((await keys("POST", "", viewer, { name: "x" })).statusCode).toBe(403);
  });

  it("nome repetido: 409", async () => {
    await newKey();
    expect((await keys("POST", "", admin, { name: "tecnicos" })).statusCode).toBe(409);
  });

  it("edita nome e descrição; nome repetido dá 409", async () => {
    const { key, token } = await newKey();
    await newKey("outra");
    const res = await keys("PATCH", `/${key.id}`, admin, { name: "equipe-tecnica", description: "instalação" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: "equipe-tecnica", description: "instalação" });
    expect(res.json()).not.toHaveProperty("tokenHash");
    expect(audited("service.key.update")[0]).toMatchObject({ actor: "boss", target: "equipe-tecnica", ok: true });
    // o token continua o mesmo
    expect((await provision(token)).json().account.createdBy).toBe("prv:equipe-tecnica");
    expect((await keys("PATCH", `/${key.id}`, admin, { name: "outra" })).statusCode).toBe(409);
    expect((await keys("PATCH", `/${key.id}`, viewer, { description: "x" })).statusCode).toBe(403);
    expect((await keys("PATCH", `/${key.id}`, admin, { tokenHash: "x" })).statusCode).toBe(400);
  });

  it("revoga e apaga", async () => {
    const { key } = await newKey();
    expect((await keys("POST", `/${key.id}/revoke`, admin)).json().revokedAt).toBeTruthy();
    expect((await keys("DELETE", `/${key.id}`, admin)).statusCode).toBe(204);
    expect(db.keys).toEqual([]);
  });
});

describe("POST /v1/provision/centrals (central se cadastrando com a chave)", () => {
  it("cria a central e devolve o token dela", async () => {
    const { token } = await newKey();
    const res = await provision(token);
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.token).toMatch(/^uoe_svc_/);
    expect(body.account).toMatchObject({ name: "123-456-acme", root_path: "clientes/123-456-acme", createdBy: "prv:tecnicos" });
    expect(body.account).not.toHaveProperty("tokenHash");
    expect(db.keys[0].lastUsedAt).toBeInstanceOf(Date);
    expect(audited("service.create")[0]).toMatchObject({ actorType: "service", actor: "prv:tecnicos", target: "123-456-acme", ok: true });
  });

  it("central que já existe: 409, sem mexer no token dela", async () => {
    const { token } = await newKey();
    await provision(token);
    const before = db.accounts[0].tokenHash;
    expect((await provision(token)).statusCode).toBe(409);
    expect(db.accounts[0].tokenHash).toBe(before);
  });

  it("corpo inválido: 400", async () => {
    const { token } = await newKey();
    expect((await provision(token, { name: "Nome Com Espaço", root_path: "x" })).statusCode).toBe(400);
  });

  it("recusa chave revogada, desconhecida, ausente, token de central e login de pessoa", async () => {
    const { key, token } = await newKey();
    await keys("POST", `/${key.id}/revoke`, admin);
    expect((await provision(token)).statusCode).toBe(401);
    expect((await provision("uoe_prv_" + "A".repeat(43))).statusCode).toBe(401);
    expect((await provision(null)).statusCode).toBe(401);
    expect((await provision(generateServiceToken().token)).statusCode).toBe(401);
    expect((await provision(admin.authorization.slice(7))).statusCode).toBe(401);
    expect(db.accounts).toEqual([]);
    expect(audited("service.create").every((e) => e.ok === false)).toBe(true);
  });

  it("a chave não serve para mais nada: nem painel, nem upload", async () => {
    const { token } = await newKey();
    const auth = { authorization: `Bearer ${token}` };
    expect((await app.inject({ method: "GET", url: "/v1/service-accounts", headers: auth })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/upload", headers: auth })).statusCode).toBe(401);
  });
});
