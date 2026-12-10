import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import jwt from "jsonwebtoken";

const db = vi.hoisted(() => ({ users: {}, config: null, accounts: [], uploads: [] }));
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async ({ where }) => db.users[where.token] ?? null) },
    alertConfig: {
      findUnique: vi.fn(async () => db.config),
      upsert: vi.fn(async ({ create }) => (db.config ??= { ...create })),
      update: vi.fn(async ({ data }) => Object.assign(db.config, data)),
      updateMany: vi.fn(async ({ where, data }) => {
        if (!db.config || db.config.lastSentDay === where.OR?.[1]?.lastSentDay?.not) return { count: 0 };
        if (db.config.lastSentDay === data.lastSentDay) return { count: 0 };
        Object.assign(db.config, data);
        return { count: 1 };
      }),
    },
    serviceAccount: { findMany: vi.fn(async () => db.accounts) },
    auditEvent: { findMany: vi.fn(async () => db.uploads) },
  },
}));
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { dailyAlertTick } from "../../services/v1/alerts/index.js";

const SECRET = "test-secret";
const WEBHOOK = "https://discord.com/api/webhooks/123/abc";
let app, admin, viewer;
const person = (username, role, permissions) => {
  const t = jwt.sign({ username, role }, SECRET);
  db.users[t] = { id: 1, username, role, permissions };
  return { authorization: `Bearer ${t}` };
};
const call = (method, url, headers, payload) => app.inject({ method, url: `/v1/alerts${url}`, headers, payload });
const hoursAgo = (n) => new Date(Date.now() - n * 3600_000);

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  admin = person("boss", "admin");
  viewer = person("olho", "user", ["upload", "panel.view"]);
  app = await buildApp();
});
let fetchMock;
beforeEach(() => {
  db.config = null;
  db.accounts = [
    { name: "parada", displayName: null, createdAt: hoursAgo(500), lastUsedAt: hoursAgo(60), revokedAt: null },
    { name: "dupla", displayName: "Dupla SA", createdAt: hoursAgo(500), lastUsedAt: hoursAgo(2), revokedAt: null },
  ];
  db.uploads = [
    { actor: "svc:dupla", ip: "189.1.1.1", at: hoursAgo(3) },
    { actor: "svc:dupla", ip: "200.2.2.2", at: hoursAgo(5) },
  ];
  fetchMock = vi.fn(async () => ({ ok: true, status: 204, text: async () => "" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /v1/alerts", () => {
  it("lista centrais sem backup e com mais de um IP (panel.view basta)", async () => {
    const res = await call("GET", "", viewer);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.stale.map((s) => s.name)).toEqual(["parada"]);
    expect(body.multiIp).toEqual([{ name: "dupla", displayName: "Dupla SA", ips: ["189.1.1.1", "200.2.2.2"] }]);
    expect(body).toMatchObject({ staleHours: 48, ipWindowDays: 7 });
  });
  it("cada tipo de alerta pode ser desligado", async () => {
    await call("PATCH", "/config", admin, { staleEnabled: false });
    let body = (await call("GET", "", viewer)).json();
    expect(body.stale).toEqual([]);
    expect(body.multiIp).toHaveLength(1);
    await call("PATCH", "/config", admin, { staleEnabled: true, multiIpEnabled: false });
    body = (await call("GET", "", viewer)).json();
    expect(body.stale).toHaveLength(1);
    expect(body.multiIp).toEqual([]);
    expect((await call("GET", "/config", viewer)).json()).toMatchObject({ staleEnabled: true, multiIpEnabled: false });
  });
  it("os limites seguem a configuração", async () => {
    await call("PATCH", "/config", admin, { staleHours: 72 });
    expect((await call("GET", "", viewer)).json().stale).toEqual([]);
  });
});

describe("/v1/alerts/config", () => {
  it("nunca devolve o webhook, só se ele existe", async () => {
    await call("PATCH", "/config", admin, { discordEnabled: true, webhookUrl: WEBHOOK, sendTime: "09:30" });
    const res = await call("GET", "/config", viewer);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ discordEnabled: true, webhookSet: true, sendTime: "09:30", staleHours: 48, ipWindowDays: 7 });
    expect(JSON.stringify(res.json())).not.toContain("abc");
  });
  it("mudar exige panel.configure e valida os campos", async () => {
    expect((await call("PATCH", "/config", viewer, { staleHours: 10 })).statusCode).toBe(403);
    for (const bad of [{ sendTime: "25:00" }, { staleHours: 0 }, { ipWindowDays: 400 }, { webhookUrl: "https://exemplo.com/x" }, { webhookUrl: "http://discord.com/api/webhooks/1/a" }])
      expect((await call("PATCH", "/config", admin, bad)).statusCode, JSON.stringify(bad)).toBe(400);
  });
  it("webhook null apaga", async () => {
    await call("PATCH", "/config", admin, { webhookUrl: WEBHOOK });
    await call("PATCH", "/config", admin, { webhookUrl: null });
    expect((await call("GET", "/config", admin)).json().webhookSet).toBe(false);
  });
});

describe("POST /v1/alerts/test", () => {
  it("manda o resumo agora para o webhook", async () => {
    await call("PATCH", "/config", admin, { webhookUrl: WEBHOOK });
    const res = await call("POST", "/test", admin);
    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe(WEBHOOK);
    expect(fetchMock.mock.calls[0][1].body).toContain("parada");
  });
  it("sem webhook: 400 explicando", async () => {
    const res = await call("POST", "/test", admin);
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("Discord recusou: 502 com o motivo", async () => {
    await call("PATCH", "/config", admin, { webhookUrl: WEBHOOK });
    fetchMock.mockResolvedValue({ ok: false, status: 404, text: async () => "Unknown Webhook" });
    const res = await call("POST", "/test", admin);
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toContain("404");
  });
});

describe("POST /v1/alerts/ping", () => {
  it("manda só uma mensagem de teste, sem os alertas", async () => {
    await call("PATCH", "/config", admin, { webhookUrl: WEBHOOK });
    const res = await call("POST", "/ping", admin);
    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const body = fetchMock.mock.calls[0][1].body;
    expect(body).toMatch(/teste/i);
    expect(body).not.toContain("parada");
  });
  it("sem webhook: 400; sem panel.configure: 403", async () => {
    expect((await call("POST", "/ping", admin)).statusCode).toBe(400);
    expect((await call("POST", "/ping", viewer)).statusCode).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("resumo diário (worker)", () => {
  const tz = "America/Sao_Paulo";
  const at = (iso) => new Date(iso); // 12:00Z = 09:00 em SP
  beforeEach(async () => {
    await call("PATCH", "/config", admin, { discordEnabled: true, webhookUrl: WEBHOOK, sendTime: "08:00" });
  });
  it("manda uma vez por dia, depois do horário", async () => {
    expect(await dailyAlertTick(at("2026-12-10T10:00:00Z"), tz)).toBe(false); // 07:00 local: ainda não
    expect(await dailyAlertTick(at("2026-12-10T12:00:00Z"), tz)).toBe(true);
    expect(await dailyAlertTick(at("2026-12-10T13:00:00Z"), tz)).toBe(false); // já mandou hoje
    expect(await dailyAlertTick(at("2026-12-11T12:00:00Z"), tz)).toBe(true); // dia seguinte
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("desligado: não manda", async () => {
    await call("PATCH", "/config", admin, { discordEnabled: false });
    expect(await dailyAlertTick(at("2026-12-10T12:00:00Z"), tz)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sem nenhum alerta: não incomoda o canal", async () => {
    db.accounts = [];
    expect(await dailyAlertTick(at("2026-12-10T12:00:00Z"), tz)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
