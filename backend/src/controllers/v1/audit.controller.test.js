import { describe, it, expect, vi, beforeAll } from "vitest";
import jwt from "jsonwebtoken";

const db = vi.hoisted(() => ({ users: {} }));
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async ({ where }) => db.users[where.token] ?? null) },
    serviceAccount: { findUnique: vi.fn(async () => null) },
  },
}));
vi.mock("../../services/v1/audit/index.js", () => ({
  audit: vi.fn(async () => {}),
  listAudit: vi.fn(async () => ({ data: [{ id: 1, action: "upload", ok: true }], nextCursor: null })),
}));

import { buildApp } from "../../../test/helpers/build-app.js";
import { listAudit } from "../../services/v1/audit/index.js";

const SECRET = "test-secret";
let app, admin, user;
const token = (username, role) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role };
  return { authorization: `Bearer ${t}` };
};
const get = (qs, headers) => app.inject({ method: "GET", url: `/v1/audit${qs}`, headers });

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  admin = token("boss", "admin");
  user = token("joe", "user");
  app = await buildApp();
});

describe("GET /v1/audit", () => {
  it("admin lista com filtros convertidos", async () => {
    const res = await get("?category=upload&ok=false&actor=svc&limit=20&cursor=99&from=2026-12-01T00:00:00Z", admin);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: [{ id: 1, action: "upload", ok: true }], nextCursor: null });
    expect(listAudit).toHaveBeenLastCalledWith(expect.objectContaining({ category: "upload", ok: false, actor: "svc", limit: 20, cursor: 99, from: "2026-12-01T00:00:00Z" }));
  });
  it("parâmetros inválidos dão 400", async () => {
    for (const qs of ["?limit=0", "?limit=500", "?cursor=abc", "?category=xpto", "?ok=talvez", "?from=ontem"]) {
      expect((await get(qs, admin)).statusCode, qs).toBe(400);
    }
  });
  it("papel user 403, sem login 401, token de serviço 401", async () => {
    expect((await get("", user)).statusCode).toBe(403);
    expect((await get("")).statusCode).toBe(401);
    expect((await get("", { authorization: "Bearer uoe_svc_" + "a".repeat(43) })).statusCode).toBe(401);
  });
});
