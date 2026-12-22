import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import crypto from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const db = vi.hoisted(() => ({ users: [], sessions: [] }));
const match = (r, where) =>
  Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && "not" in v) return r[k] != null;
    if (v && typeof v === "object" && "lt" in v) return r[k] < v.lt;
    return r[k] === v;
  });
vi.mock("../../prisma/client.js", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }) => db.users.find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null),
      findFirst: vi.fn(async ({ where }) => db.users.find((u) => u.email?.toLowerCase() === where.email.equals.toLowerCase() && u.aegisSub == null) ?? null),
      update: vi.fn(async ({ where, data }) => Object.assign(db.users.find((u) => u.id === where.id), data)),
    },
    userPreference: { findUnique: vi.fn(async () => null) },
    panelSession: {
      create: vi.fn(async ({ data }) => { const r = { id: db.sessions.length + 1, permissions: null, aegisOrgId: null, ...data }; db.sessions.push(r); return r; }),
      findUnique: vi.fn(async ({ where }) => db.sessions.find((r) => r.tokenHash === where.tokenHash) ?? null),
      update: vi.fn(async ({ where, data }) => Object.assign(db.sessions.find((r) => r.id === where.id), data)),
      delete: vi.fn(async ({ where }) => { db.sessions = db.sessions.filter((r) => r.id !== where.id); }),
      deleteMany: vi.fn(async ({ where }) => {
        const before = db.sessions.length;
        db.sessions = db.sessions.filter((r) => !match(r, where));
        return { count: before - db.sessions.length };
      }),
    },
  },
}));
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { aegisConfig, fromAegis } from "../../services/v1/aegis/index.js";
import { createSession } from "../../services/v1/sessions/index.js";

const ISSUER = "https://aegis.example.com";
const SECRET = `whsec_${Buffer.from("segredo-do-webhook").toString("base64")}`;
const ENV = {
  AEGIS_ENABLED: "true",
  AEGIS_ISSUER: ISSUER,
  AEGIS_CLIENT_ID: "uoe-client",
  AEGIS_CLIENT_SECRET: "s3cr3t",
  AEGIS_REDIRECT_URI: "https://uoe.example.com/v1/panel/aegis/callback",
  AEGIS_WEBHOOK_SECRET: SECRET,
};
let app, key, jwk, nonce;
// o que o Aegis falso põe nos tokens da próxima troca
const next = { sub: "sub-ana", email: "ana@example.com", email_verified: true, permissions: ["uoe:panel:view", "uoe:users:list"] };

const sign = (claims, typ) =>
  new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1", typ }).setIssuer(ISSUER).setAudience("uoe-client").setIssuedAt().setExpirationTime("5m").sign(key);

/** O Aegis falso: discovery, JWKS e /token (devolve tokens com o nonce que o UOE mandou). */
function fakeAegis() {
  return vi.fn(async (url, init) => {
    const u = String(url);
    if (u.endsWith("/.well-known/openid-configuration"))
      return Response.json({ issuer: ISSUER, authorization_endpoint: `${ISSUER}/authorize`, token_endpoint: `${ISSUER}/token`, jwks_uri: `${ISSUER}/jwks.json` });
    if (u.endsWith("/jwks.json")) return Response.json({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] });
    if (u.endsWith("/token")) {
      expect(init.headers.authorization).toBe(`Basic ${Buffer.from("uoe-client:s3cr3t").toString("base64")}`);
      const { permissions, ...id } = next;
      return Response.json({
        access_token: await sign({ sub: next.sub, org_id: "org-1", permissions }, "at+jwt"),
        id_token: await sign({ ...id, nonce }, "JWT"),
      });
    }
    return new Response("not found", { status: 404 });
  });
}

/** Começa e volta do Aegis como um navegador: cookie do state, código, callback. */
async function signIn({ cookie = true } = {}) {
  const start = await app.inject({ method: "GET", url: "/v1/panel/aegis/start" });
  const to = new URL(start.headers.location);
  const setCookie = String(start.headers["set-cookie"]);
  const state = to.searchParams.get("state");
  nonce = to.searchParams.get("nonce");
  const back = await app.inject({
    method: "GET",
    url: `/v1/panel/aegis/callback?code=c1&state=${state}&iss=${encodeURIComponent(ISSUER)}`,
    headers: cookie ? { cookie: setCookie.split(";")[0] } : {},
  });
  return { start, to, setCookie, back, hash: new URLSearchParams(new URL(back.headers.location).hash.slice(1)) };
}

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret";
  const pair = await generateKeyPair("RS256", { extractable: true });
  key = pair.privateKey;
  jwk = await exportJWK(pair.publicKey);
  app = await buildApp();
});
beforeEach(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
  db.users = [{ id: 1, username: "ana", role: "admin", permissions: null, email: "Ana@example.com", aegisSub: null, disabledAt: null, token: "t", root_path: null, password: "x" }];
  db.sessions = [];
  Object.assign(next, { sub: "sub-ana", email: "ana@example.com", email_verified: true, permissions: ["uoe:panel:view", "uoe:users:list"] });
});
afterAll(() => vi.unstubAllGlobals());

const on = () => {
  Object.assign(process.env, ENV);
  vi.stubGlobal("fetch", fakeAegis());
};

describe("login pelo Aegis", () => {
  it("desligado: o painel não mostra o botão e /start é 404", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/panel/aegis" })).json()).toEqual({ enabled: false });
    expect((await app.inject({ method: "GET", url: "/v1/panel/aegis/start" })).statusCode).toBe(404);
  });

  it("ligado sem tudo: o boot para dizendo o que falta", () => {
    expect(() => aegisConfig({ AEGIS_ENABLED: "true", AEGIS_ISSUER: ISSUER })).toThrow(/AEGIS_CLIENT_ID, AEGIS_CLIENT_SECRET, AEGIS_REDIRECT_URI/);
  });

  it("entra, liga a conta pelo e-mail confirmado e usa as permissões do token", async () => {
    on();
    const { to, setCookie, hash } = await signIn();
    expect(to.searchParams.get("code_challenge_method")).toBe("S256");
    expect(setCookie).toMatch(/HttpOnly/);
    const token = hash.get("aegis_session");
    expect(token).toMatch(/^uoe_ses_/);
    expect(db.users[0].aegisSub).toBe("sub-ana");
    const me = (await app.inject({ method: "GET", url: "/v1/users/me", headers: { authorization: `Bearer ${token}` } })).json();
    expect(me.permissions).toEqual(["panel.view", "users.list"]);
    expect(me.via).toBe("aegis");
  });

  it("sem o cookie do state: recusa", async () => {
    on();
    expect((await signIn({ cookie: false })).hash.get("aegis_error")).toBe("state");
  });

  it("sem conta no UOE: avisa", async () => {
    on();
    next.email = "outra@example.com";
    expect((await signIn()).hash.get("aegis_error")).toBe("no_account");
  });

  it("e-mail não confirmado no Aegis: não liga a conta", async () => {
    on();
    next.email_verified = false;
    expect((await signIn()).hash.get("aegis_error")).toBe("unverified");
    expect(db.users[0].aegisSub).toBeNull();
  });

  it("sem uoe:panel:view: não entra no painel", async () => {
    on();
    next.permissions = ["uoe:files:upload"];
    expect((await signIn()).hash.get("aegis_error")).toBe("no_access");
  });
});

describe("avisos do Aegis", () => {
  const send = (body, secret = SECRET) => {
    const raw = JSON.stringify(body);
    const id = "msg_1";
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${ts}.${raw}`).digest("base64");
    return app.inject({ method: "POST", url: "/v1/aegis/webhook", payload: raw, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` } });
  };

  it("assinatura errada é 401", async () => {
    Object.assign(process.env, ENV);
    expect((await send({ type: "ping", data: {} }, `whsec_${Buffer.from("outro").toString("base64")}`)).statusCode).toBe(401);
  });

  it("member.updated fecha só as sessões do Aegis daquela pessoa", async () => {
    Object.assign(process.env, ENV);
    db.users[0].aegisSub = "sub-ana";
    await createSession(1);
    await createSession(1, new Date(), { permissions: ["panel.view"], orgId: "org-1" });
    const res = await send({ type: "member.updated", timestamp: new Date().toISOString(), data: { org_id: "org-1", user_id: "sub-ana", access: false, roles: [] } });
    expect(res.statusCode).toBe(204);
    expect(db.sessions).toHaveLength(1);
    expect(db.sessions[0].aegisOrgId).toBeNull();
  });
});

describe("permissões do Aegis", () => {
  it("converte as chaves, ignora as desconhecidas e completa as dependências", () => {
    expect(fromAegis("uoe", ["uoe:users:edit", "uoe:files:upload", "outro:panel:view", "uoe:nada:x"])).toEqual(["upload", "users.list", "users.edit"]);
  });
});
