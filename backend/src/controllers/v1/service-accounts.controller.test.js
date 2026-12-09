import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

const db = vi.hoisted(() => ({ users: {}, accounts: [], nextId: 1 }));
const pick = (where) => db.accounts.find((a) => Object.entries(where).every(([k, v]) => a[k] === v)) ?? null;
const notFound = () => Object.assign(new Error("not found"), { code: "P2025" });

vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async ({ where }) => db.users[where.token] ?? null) },
    serviceAccount: {
      findMany: vi.fn(async () => [...db.accounts]),
      findUnique: vi.fn(async ({ where }) => pick(where)),
      create: vi.fn(async ({ data }) => {
        if (db.accounts.some((a) => a.name === data.name)) throw Object.assign(new Error("unique"), { code: "P2002" });
        const row = { id: db.nextId++, description: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null, ...data };
        db.accounts.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }) => {
        const row = pick(where);
        if (!row) throw notFound();
        return Object.assign(row, data);
      }),
      delete: vi.fn(async ({ where }) => {
        const row = pick(where);
        if (!row) throw notFound();
        db.accounts = db.accounts.filter((a) => a !== row);
        return row;
      }),
    },
  },
}));

import { buildApp } from "../../../test/helpers/build-app.js";
import { hashServiceToken } from "../../services/v1/service-accounts/token.js";

const SECRET = "test-secret";
let app, admin, user;
const token = (username, role) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role };
  return { authorization: `Bearer ${t}` };
};
const call = (method, url, headers, payload) => app.inject({ method, url: `/v1/service-accounts${url}`, headers, payload });
const create = (name = "123-456-acme") => call("POST", "", admin, { name, root_path: `clientes/${name}` });

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  admin = token("boss", "admin");
  user = token("joe", "user");
  app = await buildApp();
});
beforeEach(() => {
  db.accounts = [];
  db.nextId = 1;
});

describe("/v1/service-accounts", () => {
  it("cria, devolve o token uma vez e guarda só o hash", async () => {
    const res = await create();
    expect(res.statusCode).toBe(201);
    const { account, token: tk } = res.json();
    expect(tk).toMatch(/^uoe_svc_/);
    expect(account).not.toHaveProperty("tokenHash");
    expect(account).toMatchObject({ name: "123-456-acme", root_path: "clientes/123-456-acme", createdBy: "boss", tokenPrefix: tk.slice(8, 16) });
    expect(db.accounts[0].tokenHash).toBe(hashServiceToken(tk));
  });

  it("nome repetido dá 409 com mensagem", async () => {
    await create();
    const res = await create();
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe("Já existe uma conta de serviço com esse nome.");
  });

  it("corpo inválido dá 400", async () => {
    expect((await call("POST", "", admin, { name: "Acme", root_path: "x" })).statusCode).toBe(400);
  });

  it("lista sem hash nem token", async () => {
    await create();
    const res = await call("GET", "", admin);
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(1);
    expect(res.json().data[0]).not.toHaveProperty("tokenHash");
    expect(res.json().data[0]).not.toHaveProperty("token");
  });

  it("gerar token novo troca o hash e o antigo deixa de existir", async () => {
    const first = (await create()).json();
    const res = await call("POST", `/${first.account.id}/token`, admin);
    expect(res.statusCode).toBe(200);
    const next = res.json().token;
    expect(next).not.toBe(first.token);
    expect(db.accounts[0].tokenHash).toBe(hashServiceToken(next));
    expect(db.accounts.some((a) => a.tokenHash === hashServiceToken(first.token))).toBe(false);
  });

  it("revoga e reativa", async () => {
    const { account } = (await create()).json();
    const r = await call("POST", `/${account.id}/revoke`, admin);
    expect(r.statusCode).toBe(200);
    expect(r.json().revokedAt).not.toBeNull();
    const back = await call("POST", `/${account.id}/restore`, admin);
    expect(back.json().revokedAt).toBeNull();
  });

  it("edita pasta e descrição", async () => {
    const { account } = (await create()).json();
    const res = await call("PATCH", `/${account.id}`, admin, { root_path: "clientes/outra", description: "central sp" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ root_path: "clientes/outra", description: "central sp" });
  });

  it("apaga", async () => {
    const { account } = (await create()).json();
    expect((await call("DELETE", `/${account.id}`, admin)).statusCode).toBe(204);
    expect(db.accounts).toHaveLength(0);
  });

  it("id inexistente dá 404", async () => {
    for (const [m, u, body] of [["PATCH", "/99", { description: "x" }], ["POST", "/99/token"], ["POST", "/99/revoke"], ["POST", "/99/restore"], ["DELETE", "/99"]]) {
      const res = await call(m, u, admin, body);
      expect(res.statusCode, `${m} ${u}`).toBe(404);
      expect(res.json().error).toBe("Conta de serviço não encontrada.");
    }
  });

  it("papel user não gerencia (403); sem login, 401", async () => {
    expect((await call("GET", "", user)).statusCode).toBe(403);
    expect((await call("GET", "")).statusCode).toBe(401);
  });

  it("token de serviço não entra no painel nem nas rotas de gerenciamento", async () => {
    const { token: tk } = (await create()).json();
    const h = { authorization: `Bearer ${tk}` };
    expect((await call("GET", "", h)).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/users/me", headers: h })).statusCode).toBe(401);
  });
});
