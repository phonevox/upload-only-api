import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// banco em memória: pessoas e sessões do painel
const db = vi.hoisted(() => ({ users: [], sessions: [] }));
vi.mock("../../prisma/client.js", () => {
  const find = (where) => db.users.find((u) => (where.id && u.id === where.id) || (where.username && u.username === where.username) || (where.token && u.token === where.token)) ?? null;
  return {
    prisma: {
      user: {
        findUnique: vi.fn(async ({ where }) => find(where)),
        findMany: vi.fn(async () => db.users.map((u) => ({ ...u }))),
        update: vi.fn(async ({ where, data }) => Object.assign(find(where), data)),
        create: vi.fn(async ({ data }) => { const u = { id: db.users.length + 1, disabledAt: null, description: null, ...data }; db.users.push(u); return u; }),
      },
      userPreference: { findUnique: vi.fn(async () => null) },
      panelSession: {
        create: vi.fn(async ({ data }) => { const r = { id: db.sessions.length + 1, ...data }; db.sessions.push(r); return r; }),
        findUnique: vi.fn(async ({ where }) => db.sessions.find((r) => r.tokenHash === where.tokenHash) ?? null),
        update: vi.fn(async ({ where, data }) => Object.assign(db.sessions.find((r) => r.id === where.id), data)),
        delete: vi.fn(async ({ where }) => { db.sessions = db.sessions.filter((r) => r.id !== where.id); }),
        deleteMany: vi.fn(async ({ where }) => {
          const before = db.sessions.length;
          db.sessions = db.sessions.filter((r) => !(where.userId !== undefined ? r.userId === where.userId : r.tokenHash === where.tokenHash));
          return { count: before - db.sessions.length };
        }),
      },
    },
  };
});
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
import { generateHash } from "../../utils/bcrypt/index.js";

const SECRET = "test-secret";
let app;
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);
const bearer = (token) => ({ authorization: `Bearer ${token}` });
const person = async (id, username, role, extra = {}) => {
  const token = jwt.sign({ username, role }, SECRET);
  return { id, username, role, permissions: null, password: await generateHash("segredo1"), token, root_path: null, email: null, description: null, disabledAt: null, ...extra };
};
const call = (method, url, token, payload) => app.inject({ method, url, headers: token ? bearer(token) : {}, payload });

let admin, central, root;
beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  app = await buildApp();
});
beforeEach(async () => {
  root = await person(1, "root", "superadmin");
  admin = await person(2, "ana", "admin");
  central = await person(3, "acme", "user", { root_path: "clientes/acme" });
  db.users = [root, admin, central];
  db.sessions = [];
  audit.mockClear();
});

describe("desativar e reativar conta de usuário", () => {
  it("desativada: não entra no painel, não usa o token e aparece na lista", async () => {
    const res = await call("POST", "/v1/users/acme/disable", admin.token);
    expect(res.statusCode).toBe(200);
    expect(res.json().disabledAt).toBeTruthy();
    expect(audited("user.disable")[0]).toMatchObject({ actor: "ana", target: "acme", ok: true });

    // token de API (o que a central usa) e login: recusados
    expect((await call("GET", "/v1/users/me", central.token)).statusCode).toBe(401);
    expect((await call("POST", "/v1/upload", central.token)).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/panel/login", payload: { username: "acme", password: "segredo1" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/v1/users/login", payload: { username: "acme", password: "segredo1" } })).statusCode).toBe(403);

    const list = (await call("GET", "/v1/users", admin.token)).json().data;
    expect(list.find((u) => u.username === "acme").disabledAt).toBeTruthy();
  });

  it("reativar devolve o acesso com o mesmo token", async () => {
    await call("POST", "/v1/users/acme/disable", admin.token);
    const res = await call("POST", "/v1/users/acme/enable", admin.token);
    expect(res.statusCode).toBe(200);
    expect(res.json().disabledAt).toBeNull();
    expect(audited("user.enable")[0]).toMatchObject({ target: "acme", ok: true });
    expect((await call("GET", "/v1/users/me", central.token)).statusCode).toBe(200);
  });

  it("desativar derruba as sessões abertas do painel na hora", async () => {
    const login = await app.inject({ method: "POST", url: "/v1/panel/login", payload: { username: "acme", password: "segredo1" } });
    const session = login.json().token;
    expect((await call("GET", "/v1/users/me", session)).statusCode).toBe(200);
    await call("POST", "/v1/users/acme/disable", admin.token);
    expect((await call("GET", "/v1/users/me", session)).statusCode).toBe(401);
  });

  it("não desativa a si mesmo, nem o root, nem quem não pode gerenciar", async () => {
    expect((await call("POST", "/v1/users/ana/disable", admin.token)).statusCode).toBe(403);
    expect((await call("POST", "/v1/users/root/disable", admin.token)).statusCode).toBe(403);
    expect((await call("POST", "/v1/users/ana/disable", central.token)).statusCode).toBe(403);
    expect(db.users.every((u) => u.disabledAt === null)).toBe(true);
  });

  it("conta que não existe: 404", async () => {
    expect((await call("POST", "/v1/users/ninguem/disable", admin.token)).statusCode).toBe(404);
  });
});

describe("nota da conta de usuário", () => {
  it("grava na criação e na edição, e volta na lista", async () => {
    const created = await call("POST", "/v1/users/register", admin.token, { username: "nova", password: "segredo1", description: "central da matriz" });
    expect(created.statusCode).toBe(201);
    expect((await call("PATCH", "/v1/users/acme", admin.token, { description: "cliente desde 2024" })).statusCode).toBe(200);
    const list = (await call("GET", "/v1/users", admin.token)).json().data;
    expect(list.find((u) => u.username === "nova").description).toBe("central da matriz");
    expect(list.find((u) => u.username === "acme").description).toBe("cliente desde 2024");
  });

  it("recusa token colado na nota", async () => {
    const res = await call("PATCH", "/v1/users/acme", admin.token, { description: `token ${central.token}` });
    expect(res.statusCode).toBe(400);
  });
});
