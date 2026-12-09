import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// usuários em memória, indexados por username
const db = vi.hoisted(() => ({ users: {} }));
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
  },
}));

import { buildApp } from "../../../test/helpers/build-app.js";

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
