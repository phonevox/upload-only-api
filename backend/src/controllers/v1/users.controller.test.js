import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// usuários em memória, indexados por username
const db = vi.hoisted(() => ({ users: {}, prefs: {} }));
const find = (where) =>
  Object.values(db.users).find((u) => (where.token && u.token === where.token) || (where.username && u.username === where.username) || (where.email && u.email === where.email)) ?? null;
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }) => find(where)),
      create: vi.fn(async ({ data }) => (db.users[data.username] = { id: Object.keys(db.users).length + 1, ...data })),
      update: vi.fn(async ({ where, data }) => Object.assign(db.users[where.username], data)),
      delete: vi.fn(async ({ where }) => delete db.users[where.username]),
      findMany: vi.fn(async () => Object.values(db.users)),
    },
    userPreference: {
      findUnique: vi.fn(async ({ where }) => db.prefs[where.userId] ?? null),
      upsert: vi.fn(async ({ where, create, update }) => (db.prefs[where.userId] = { userId: where.userId, ...(db.prefs[where.userId] ? update : create) })),
      deleteMany: vi.fn(async ({ where }) => { const count = db.prefs[where.userId] ? 1 : 0; delete db.prefs[where.userId]; return { count }; }),
    },
  },
}));

vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);

const SECRET = "test-secret";
let app;
const as = (username) => ({ authorization: `Bearer ${db.users[username].token}` });
const addUser = (username, role, email = null) => {
  db.users[username] = { id: Object.keys(db.users).length + 1, username, role, email, password: "x", token: jwt.sign({ username, role }, SECRET) };
};
const req = (method, url, headers, payload) => app.inject({ method, url, headers, payload });

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  app = await buildApp();
});
beforeEach(() => {
  db.users = {};
  db.prefs = {};
  addUser("root", "superadmin");
  addUser("boss", "admin");
  addUser("joe", "user", "joe@x.com");
});

describe("/v1/users", () => {
  it("admin não cria, promove, edita nem remove superadmin; superadmin pode", async () => {
    expect((await req("POST", "/v1/users/register", as("boss"), { username: "s2", password: "123456", role: "superadmin" })).statusCode).toBe(403);
    expect((await req("PATCH", "/v1/users/joe", as("boss"), { role: "superadmin" })).statusCode).toBe(403);
    expect((await req("PATCH", "/v1/users/root", as("boss"), { password: "hacked1" })).statusCode).toBe(403);
    expect((await req("DELETE", "/v1/users/root", as("boss"))).statusCode).toBe(403);

    expect((await req("PATCH", "/v1/users/joe", as("boss"), { role: "admin" })).statusCode).toBe(200);
    expect((await req("POST", "/v1/users/register", as("root"), { username: "s2", password: "123456", role: "superadmin" })).statusCode).toBe(201);
  });

  it("PATCH não devolve o token do usuário", async () => {
    const res = await req("PATCH", "/v1/users/joe", as("boss"), { root_path: "/joe" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).not.toHaveProperty("token");
  });

  it("duplicados e role inválida viram 4xx, não 500", async () => {
    expect((await req("POST", "/v1/users/register", as("boss"), { username: "joe", password: "123456" })).statusCode).toBe(409);
    expect((await req("PATCH", "/v1/users/boss", as("boss"), { email: "joe@x.com" })).statusCode).toBe(409);
    expect((await req("POST", "/v1/users/register", as("boss"), { username: "c", password: "123456", role: "client" })).statusCode).toBe(400);
  });
});

describe("/v1/users/me/appearance", () => {
  const ap = { v: 1, mode: "dark", preset: "custom", base: { bgDark: "#000000", bgLight: "#FFFFFF", c30: "#b7a4ff", c10: "#c3f26b" }, font: "space-mono" };

  it("me devolve appearance null sem preferência", async () => {
    const res = await req("GET", "/v1/users/me", as("joe"));
    expect(res.json()).toMatchObject({ username: "joe", appearance: null });
  });
  it("PUT grava só para quem está logado e o me passa a devolver", async () => {
    const put = await req("PUT", "/v1/users/me/appearance", as("boss"), ap);
    expect(put.statusCode).toBe(200);
    expect(put.json().base.bgLight).toBe("#ffffff");
    expect((await req("GET", "/v1/users/me", as("boss"))).json().appearance.mode).toBe("dark");
    expect((await req("GET", "/v1/users/me", as("root"))).json().appearance).toBeNull();
  });
  it("PUT inválido é 400 e sem token é 401", async () => {
    expect((await req("PUT", "/v1/users/me/appearance", as("boss"), { ...ap, mode: "x" })).statusCode).toBe(400);
    expect((await req("PUT", "/v1/users/me/appearance", {}, ap)).statusCode).toBe(401);
  });
  it("DELETE volta ao padrão e é idempotente", async () => {
    await req("PUT", "/v1/users/me/appearance", as("boss"), ap);
    expect((await req("DELETE", "/v1/users/me/appearance", as("boss"))).statusCode).toBe(204);
    expect((await req("DELETE", "/v1/users/me/appearance", as("boss"))).statusCode).toBe(204);
    expect((await req("GET", "/v1/users/me", as("boss"))).json().appearance).toBeNull();
  });
});

describe("auditoria de pessoas e login", () => {
  beforeEach(() => audit.mockClear());

  it("criar, editar (senha só como 'alterada') e apagar ficam registrados", async () => {
    const boss = as("boss");
    await req("POST", "/v1/users/register", boss, { username: "ana", password: "segredo1", role: "user" });
    expect(audited("user.create")[0]).toMatchObject({ actorType: "user", actor: "boss", target: "ana", ok: true });

    await req("PATCH", "/v1/users/ana", boss, { password: "outra123", root_path: "/x" });
    const upd = audited("user.update")[0];
    expect(upd).toMatchObject({ actor: "boss", target: "ana", ok: true });
    expect(upd.details.changes.password).toBe("alterada");
    expect(upd.details.changes.root_path).toEqual({ from: null, to: "/x" });
    expect(JSON.stringify(upd)).not.toContain("outra123");

    await req("DELETE", "/v1/users/ana", boss);
    expect(audited("user.delete")[0]).toMatchObject({ actor: "boss", target: "ana", ok: true });
  });

  it("recusa por papel entra como falha", async () => {
    addUser("adm", "admin");
    await req("POST", "/v1/users/register", as("adm"), { username: "sup2", password: "segredo1", role: "superadmin" });
    expect(audited("user.create")[0]).toMatchObject({ actor: "adm", target: "sup2", ok: false });
  });

  it("login certo e errado ficam registrados, sem a senha", async () => {
    await req("POST", "/v1/users/register", as("boss"), { username: "bia", password: "segredo1" });
    audit.mockClear();
    await req("POST", "/v1/users/login", {}, { username: "bia", password: "errada11" });
    await req("POST", "/v1/users/login", {}, { username: "bia", password: "segredo1" });
    const [bad, good] = audited("auth.login");
    expect(bad).toMatchObject({ actor: "bia", ok: false, details: { reason: "invalid_credentials" } });
    expect(good).toMatchObject({ actor: "bia", ok: true });
    expect(JSON.stringify(audit.mock.calls)).not.toContain("segredo1");
  });
});

describe("auditoria: revisão final", () => {
  beforeEach(() => audit.mockClear());
  it("login com usuário inexistente grava ator nulo (pode ser a senha digitada no campo errado)", async () => {
    await req("POST", "/v1/users/login", {}, { username: "minhaSenha123", password: "qualquer1" });
    const [e] = audited("auth.login");
    expect(e).toMatchObject({ actor: null, ok: false, details: { reason: "invalid_credentials" } });
    expect(JSON.stringify(audit.mock.calls)).not.toContain("minhaSenha123");
  });
  it("email já usado, ao criar e ao editar, entra como falha", async () => {
    addUser("dono", "user", "a@x.com");
    await req("POST", "/v1/users/register", as("boss"), { username: "novo", password: "segredo1", email: "a@x.com" });
    expect(audited("user.create")[0]).toMatchObject({ target: "novo", ok: false, details: { reason: "email_in_use" } });
    addUser("outro", "user");
    await req("PATCH", "/v1/users/outro", as("boss"), { email: "a@x.com" });
    expect(audited("user.update")[0]).toMatchObject({ target: "outro", ok: false, details: { reason: "email_in_use" } });
  });
});

describe("conta root e a própria conta", () => {
  beforeEach(() => { addUser("root", "superadmin"); addUser("sup", "superadmin"); audit.mockClear(); });

  it("ninguém apaga o root, nem um superadmin", async () => {
    expect((await req("DELETE", "/v1/users/root", as("sup"))).statusCode).toBe(403);
    expect(db.users.root).toBeTruthy();
    expect(audited("user.delete")[0]).toMatchObject({ target: "root", ok: false, details: { reason: "protected_root" } });
  });
  it("ninguém tira o papel do root nem edita a conta dele; só ele mesmo", async () => {
    expect((await req("PATCH", "/v1/users/root", as("sup"), { password: "outra1234" })).statusCode).toBe(403);
    expect((await req("PATCH", "/v1/users/root", as("root"), { role: "admin" })).statusCode).toBe(403);
    expect((await req("PATCH", "/v1/users/root", as("root"), { email: "r@x.com" })).statusCode).toBe(200);
  });
  it("ninguém apaga a própria conta", async () => {
    expect((await req("DELETE", "/v1/users/sup", as("sup"))).statusCode).toBe(403);
    expect(db.users.sup).toBeTruthy();
  });
});

describe("permissões ao criar e editar", () => {
  const ADMIN = ["upload", "panel.view", "panel.audit", "panel.operate", "panel.configure", "users.list", "users.create", "users.edit", "users.delete"];
  beforeEach(() => audit.mockClear());
  const user = (name) => db.users[name];

  it("cria personalizado, guarda a lista e a lista devolve efetivas + custom", async () => {
    expect((await req("POST", "/v1/users/register", as("boss"), { username: "ana", password: "segredo1", permissions: ["panel.view"] })).statusCode).toBe(201);
    expect(user("ana").permissions).toEqual(["panel.view"]);
    const ana = (await req("GET", "/v1/users", as("boss"))).json().data.find((u) => u.username === "ana");
    expect(ana).toMatchObject({ permissions: ["panel.view"], custom: true });
  });
  it("não concede o que não tem", async () => {
    const res = await req("POST", "/v1/users/register", as("boss"), { username: "bob", password: "segredo1", permissions: ["download"] });
    expect(res.statusCode).toBe(403);
    expect(user("bob")).toBeUndefined();
    expect(audited("user.create")[0]).toMatchObject({ target: "bob", ok: false, details: { reason: "grant_exceeds_own" } });
  });
  it("lista igual ao preset guarda null", async () => {
    await req("POST", "/v1/users/register", as("boss"), { username: "cid", password: "segredo1", role: "admin", permissions: [...ADMIN].reverse() });
    expect(user("cid").permissions ?? null).toBeNull();
  });
  it("não mexe em quem tem algo que ele não tem", async () => {
    addUser("dan", "user");
    user("dan").permissions = ["download"];
    expect((await req("PATCH", "/v1/users/dan", as("boss"), { root_path: "/x" })).statusCode).toBe(403);
    expect((await req("DELETE", "/v1/users/dan", as("boss"))).statusCode).toBe(403);
  });
  it("ninguém muda as próprias permissões; mandar as mesmas passa", async () => {
    const res = await req("PATCH", "/v1/users/boss", as("boss"), { permissions: ["upload"] });
    expect(res.statusCode).toBe(403);
    expect(audited("user.update")[0]).toMatchObject({ ok: false, details: { reason: "self_permissions" } });
    expect((await req("PATCH", "/v1/users/boss", as("boss"), { permissions: ADMIN })).statusCode).toBe(200);
  });
  it("mudar só o papel volta a seguir o preset", async () => {
    addUser("eva", "user");
    user("eva").permissions = ["upload", "panel.view"];
    await req("PATCH", "/v1/users/eva", as("boss"), { role: "admin" });
    const eva = (await req("GET", "/v1/users", as("boss"))).json().data.find((u) => u.username === "eva");
    expect(eva).toMatchObject({ role: "admin", permissions: ADMIN, custom: false });
  });
  it("criar sem apagar: DELETE 403", async () => {
    addUser("criador", "user");
    user("criador").permissions = ["users.create"];
    addUser("alvo", "user");
    expect((await req("DELETE", "/v1/users/alvo", as("criador"))).statusCode).toBe(403);
  });
  it("auditoria mostra as permissões efetivas antes e depois", async () => {
    addUser("fil", "user");
    await req("PATCH", "/v1/users/fil", as("boss"), { permissions: ["upload", "panel.view"] });
    expect(audited("user.update")[0].details.changes.permissions).toEqual({ from: ["upload"], to: ["upload", "panel.view"] });
  });
  it("me traz permissões e custom", async () => {
    expect((await req("GET", "/v1/users/me", as("boss"))).json()).toMatchObject({ permissions: ADMIN, custom: false });
  });
});

describe("escalada por ator personalizado", () => {
  beforeEach(() => {
    audit.mockClear();
    addUser("gestor", "user");
    db.users.gestor.permissions = ["upload", "users.list", "users.create", "users.edit"];
    addUser("alvo2", "user");
  });

  it("PATCH só com role admin (sem lista) é 403 e nada muda", async () => {
    const res = await req("PATCH", "/v1/users/alvo2", as("gestor"), { role: "admin" });
    expect(res.statusCode).toBe(403);
    expect(db.users.alvo2.role).toBe("user");
    expect(audited("user.update")[0]).toMatchObject({ ok: false, details: { reason: "grant_exceeds_own" } });
  });
  it("criar com role admin é 403", async () => {
    expect((await req("POST", "/v1/users/register", as("gestor"), { username: "novo2", password: "segredo1", role: "admin" })).statusCode).toBe(403);
    expect(db.users.novo2).toBeUndefined();
  });
  it("PATCH concedendo o que não tem é 403 e nada muda", async () => {
    expect((await req("PATCH", "/v1/users/alvo2", as("gestor"), { permissions: ["upload", "panel.view"] })).statusCode).toBe(403);
    expect(db.users.alvo2.permissions ?? null).toBeNull();
  });
  it("criar sem nada (lista vazia) passa", async () => {
    expect((await req("POST", "/v1/users/register", as("gestor"), { username: "novo3", password: "segredo1", permissions: [] })).statusCode).toBe(201);
  });
});
