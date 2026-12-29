import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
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
      findMany: vi.fn(async () => db.users),
      create: vi.fn(async ({ data }) => {
        if (db.users.some((u) => u.email?.toLowerCase() === data.email.toLowerCase())) throw Object.assign(new Error("unique"), { code: "P2002" });
        const u = { id: db.users.length + 1, disabledAt: null, root_path: null, ...data };
        db.users.push(u);
        return u;
      }),
      update: vi.fn(async ({ where, data }) => Object.assign(db.users.find((u) => (where.id ? u.id === where.id : u.username === where.username)), data)),
    },
    serviceAccount: {
      findUnique: vi.fn(async ({ where }) => (db.svc?.tokenHash === where.tokenHash ? db.svc : null)),
      update: vi.fn(async () => ({})),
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
vi.mock("../../services/v1/upload.service.js", () => ({ testUpload: vi.fn(async (stream) => { stream.on("error", () => {}); stream.destroy(); return { id: "f" }; }) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { buildMultipart } from "../../../test/helpers/multipart.js";
import { generateServiceToken } from "../../services/v1/service-accounts/token.js";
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
  for (const k of [...Object.keys(ENV), "AEGIS_ONLY"]) delete process.env[k];
  db.svc = null;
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
    expect((await app.inject({ method: "GET", url: "/v1/panel/aegis" })).json()).toEqual({ enabled: false, only: false });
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

describe("só Aegis (AEGIS_ONLY)", () => {
  const only = () => { on(); process.env.AEGIS_ONLY = "true"; };
  const auth = (token) => ({ authorization: `Bearer ${token}` });
  const get = (url, token) => app.inject({ method: "GET", url, headers: auth(token) });
  const upload = (token) => {
    const p = buildMultipart([{ type: "field", name: "path", value: "/x" }, { type: "file", name: "file", filename: "b.tgz", value: "abc" }]);
    return app.inject({ method: "POST", url: "/v1/upload", headers: { ...auth(token), "content-type": p.contentType }, payload: p.body });
  };
  const ALL = ["files:upload", "files:download", "panel:view", "panel:audit", "panel:operate", "panel:configure", "users:list", "users:create", "users:edit", "users:delete"].map((k) => `uoe:${k}`);
  const jwtUser = (data) => {
    const token = jwt.sign({ username: data.username, role: data.role }, "test-secret");
    db.users.push({ id: db.users.length + 1, permissions: null, email: null, aegisSub: null, disabledAt: null, root_path: null, password: "x", token, ...data });
    return token;
  };

  it("o boot para sem AEGIS_ENABLED ou sem o segredo do webhook", () => {
    expect(() => aegisConfig({ AEGIS_ONLY: "true" })).toThrow(/AEGIS_ENABLED/);
    const { AEGIS_WEBHOOK_SECRET: _, ...rest } = ENV;
    expect(() => aegisConfig({ ...rest, AEGIS_ONLY: "true" })).toThrow(/AEGIS_WEBHOOK_SECRET/);
    expect(aegisConfig(rest).only).toBe(false);
  });

  it("recusa os dois logins por senha e avisa o painel", async () => {
    only();
    const payload = { username: "ana", password: "secreta" };
    expect((await app.inject({ method: "POST", url: "/v1/panel/login", payload })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/v1/users/login", payload })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/v1/panel/aegis" })).json()).toEqual({ enabled: true, only: true });
  });

  it("a sessão aberta com senha antes da virada não vale mais", async () => {
    const { token } = await createSession(1);
    expect((await get("/v1/users/me", token)).statusCode).toBe(200);
    only();
    expect((await get("/v1/users/me", token)).statusCode).toBe(401);
  });

  it("o token de API de uma conta só envia backup, nem o do root abre o painel", async () => {
    const token = jwtUser({ username: "root", role: "superadmin" });
    expect((await get("/v1/users", token)).statusCode).toBe(200);
    only();
    expect((await get("/v1/users", token)).statusCode).toBe(401);
    expect((await upload(token)).statusCode).toBe(200);
    db.users.at(-1).disabledAt = new Date();
    expect((await upload(token)).statusCode).toBe(401);
  });

  it("o token de uma central continua enviando", async () => {
    only();
    const { token, hash } = generateServiceToken();
    db.svc = { id: 1, name: "acme", root_path: "clientes/acme", tokenHash: hash, revokedAt: null };
    expect((await upload(token)).statusCode).toBe(200);
  });

  it("a primeira entrada cria a conta, sem poder próprio; a segunda usa a mesma", async () => {
    only();
    Object.assign(next, { sub: "sub-bia", email: "bia@example.com" });
    const token = (await signIn()).hash.get("aegis_session");
    expect(db.users[1]).toMatchObject({ username: "bia@example.com", role: "user", permissions: [], aegisSub: "sub-bia" });
    expect((await get("/v1/users/me", token)).json().permissions).toEqual(["panel.view", "users.list"]);
    await signIn();
    expect(db.users).toHaveLength(2);
  });

  it("não cria a conta sem e-mail confirmado, sem acesso ao painel ou com e-mail de outra pessoa", async () => {
    only();
    Object.assign(next, { sub: "sub-bia", email: "bia@example.com", email_verified: false });
    expect((await signIn()).hash.get("aegis_error")).toBe("unverified");
    Object.assign(next, { email_verified: true, permissions: ["uoe:files:upload"] });
    expect((await signIn()).hash.get("aegis_error")).toBe("no_access");
    db.users[0].aegisSub = "sub-ana";
    Object.assign(next, { email: "ana@example.com", permissions: ["uoe:panel:view"] });
    expect((await signIn()).hash.get("aegis_error")).toBe("email_in_use");
    expect(db.users).toHaveLength(1);
  });

  it("cadastro e permissões ficam no Aegis; pasta e nota continuam aqui", async () => {
    only();
    next.permissions = ALL;
    jwtUser({ username: "central-velha", role: "user" });
    const headers = auth((await signIn()).hash.get("aegis_session"));
    expect((await app.inject({ method: "POST", url: "/v1/users/register", headers, payload: { username: "x", password: "123456" } })).statusCode).toBe(403);
    for (const payload of [{ password: "123456" }, { role: "admin" }, { permissions: [] }, { email: "x@example.com" }])
      expect((await app.inject({ method: "PATCH", url: "/v1/users/central-velha", headers, payload })).statusCode).toBe(403);
    expect((await app.inject({ method: "PATCH", url: "/v1/users/central-velha", headers, payload: { description: "matriz" } })).statusCode).toBe(200);
  });

  it("só superadmin mexe na conta de outra pessoa do Aegis", async () => {
    only();
    db.users.push({ id: 2, username: "chefe", role: "user", permissions: [], email: "chefe@example.com", aegisSub: "sub-chefe", disabledAt: null, root_path: null, token: "t2", password: "!" });
    jwtUser({ username: "central-velha", role: "user" });
    next.permissions = ["uoe:files:upload", "uoe:panel:view", "uoe:users:edit", "uoe:users:delete"];
    let headers = auth((await signIn()).hash.get("aegis_session"));
    const call = async (method, url, payload) => (await app.inject({ method, url, headers, payload })).statusCode;
    expect(await call("POST", "/v1/users/chefe/disable")).toBe(403);
    expect(await call("DELETE", "/v1/users/chefe")).toBe(403);
    expect(await call("PATCH", "/v1/users/chefe", { root_path: "x" })).toBe(403);
    expect(await call("PATCH", "/v1/users/ana", { description: "eu" })).toBe(200);
    expect(await call("POST", "/v1/users/central-velha/disable")).toBe(200);
    next.permissions = ALL;
    headers = auth((await signIn()).hash.get("aegis_session"));
    expect(await call("POST", "/v1/users/chefe/disable")).toBe(200);
  });
});

it("o papel vem do token: superadmin no UOE com token limitado não mexe em superadmin", async () => {
  on();
  Object.assign(db.users[0], { role: "superadmin" });
  db.users.push({ id: 2, username: "chefe", role: "superadmin", permissions: null, email: null, aegisSub: null, disabledAt: null, token: "t2", password: "x" });
  next.permissions = ["uoe:panel:view", "uoe:users:edit"];
  const token = (await signIn()).hash.get("aegis_session");
  const res = await app.inject({ method: "POST", url: "/v1/users/chefe/disable", headers: { authorization: `Bearer ${token}` } });
  expect(res.statusCode).toBe(403);
  expect(db.users[1].disabledAt).toBeNull();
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
