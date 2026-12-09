import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import jwt from "jsonwebtoken";

vi.mock("../../prisma/client.js", () => ({
  prisma: { user: { findUnique: vi.fn() }, serviceAccount: { findUnique: vi.fn(), update: vi.fn() } },
}));

vi.mock("../../services/v1/upload.service.js", () => ({
  testUpload: vi.fn(),
}));

import { prisma } from "../../prisma/client.js";
import { testUpload } from "../../services/v1/upload.service.js";
vi.mock("../../services/v1/audit/index.js", () => ({ audit: vi.fn(async () => {}) }));

import { buildApp } from "../../../test/helpers/build-app.js";
import { audit } from "../../services/v1/audit/index.js";
const audited = (action) => audit.mock.calls.map((c) => c[0]).filter((e) => e.action === action);
import { buildMultipart } from "../../../test/helpers/multipart.js";
import { generateServiceToken } from "../../services/v1/service-accounts/token.js";

const JWT_SECRET = "test-secret";
const TEST_USERNAME = "tester";

let app;
let TEST_TOKEN;
let tmpUploadDir;
let SVC, REVOKED;

function authHeader() {
  return { authorization: `Bearer ${TEST_TOKEN}` };
}

function uploadedFiles() {
  return fs.readdirSync(tmpUploadDir);
}

// a real Drive call reads the stream to completion before resolving; mimic that here so the
// mock doesn't leave a dangling fs read handle racing our own temp-file cleanup in tests
function discardStream(stream) {
  stream.on("error", () => {});
  stream.destroy();
}

function inject(payload) {
  return app.inject({
    method: "POST",
    url: "/v1/upload",
    headers: { ...authHeader(), "content-type": payload.contentType },
    payload: payload.body,
  });
}

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  TEST_TOKEN = jwt.sign({ username: TEST_USERNAME, role: "user" }, JWT_SECRET);
  app = await buildApp();
});

beforeEach(() => {
  tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "uoe-test-"));
  process.env.TMP_UPLOAD_DIR = tmpUploadDir;

  prisma.user.findUnique.mockReset();
  prisma.user.findUnique.mockImplementation(async ({ where }) => {
    if (where.token === TEST_TOKEN) {
      return { id: 1, username: TEST_USERNAME, role: "user" };
    }
    if (where.username === TEST_USERNAME) {
      return { username: TEST_USERNAME, root_path: null };
    }
    return null;
  });

  SVC = generateServiceToken();
  REVOKED = generateServiceToken();
  prisma.serviceAccount.findUnique.mockReset();
  prisma.serviceAccount.findUnique.mockImplementation(async ({ where }) => {
    if (where.tokenHash === SVC.hash) return { id: 7, name: "123-456-acme", root_path: "clientes/123-456-acme", revokedAt: null };
    if (where.tokenHash === REVOKED.hash) return { id: 8, name: "velha", root_path: "clientes/velha", revokedAt: new Date() };
    return null;
  });
  prisma.serviceAccount.update.mockReset();
  prisma.serviceAccount.update.mockResolvedValue({});

  testUpload.mockReset();
  testUpload.mockImplementation(async (stream) => {
    discardStream(stream);
    return [{ id: "fake-drive-id", path: "x/hello.txt" }];
  });
});

afterEach(() => {
  fs.rmSync(tmpUploadDir, { recursive: true, force: true });
});

describe("POST /v1/upload", () => {
  it("rejects non-multipart requests", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/upload",
      headers: { ...authHeader(), "content-type": "application/json" },
      payload: JSON.stringify({}),
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects when no file is sent", async () => {
    const res = await inject(buildMultipart([{ type: "field", name: "path", value: "/x" }]));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe("No file uploaded");
  });

  it("uploads a valid file successfully and cleans up the temp file", async () => {
    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/reports" },
        { type: "file", name: "file", filename: "hello.txt", value: "hello world" },
      ])
    );

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).message).toBe("File uploaded");

    expect(testUpload).toHaveBeenCalledTimes(1);
    const [streamArg, filenameArg, pathArg] = testUpload.mock.calls[0];
    expect(filenameArg).toBe("hello.txt");
    expect(pathArg).toBe("/reports");

    // item 8: streamed to Drive, never buffered fully in memory
    expect(typeof streamArg.pipe).toBe("function");
    expect(Buffer.isBuffer(streamArg)).toBe(false);

    expect(uploadedFiles()).toEqual([]);
  });

  it("aceita backup grande (5 MB): o limite padrão do multipart é 1 MB", async () => {
    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/reports" },
        { type: "file", name: "file", filename: "big.tar.gz", value: Buffer.alloc(5 * 1024 * 1024, 7) },
      ])
    );
    expect(res.statusCode).toBe(200);
  });

  it("sanitizes path-traversal filenames (item 1)", async () => {
    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/x" },
        { type: "file", name: "file", filename: "../../../evil.txt", value: "pwned" },
      ])
    );

    expect(res.statusCode).toBe(200);
    const [, filenameArg] = testUpload.mock.calls[0];
    expect(filenameArg).toBe("evil.txt");
    expect(uploadedFiles()).toEqual([]);
  });

  it("cleans up the temp file when the Drive upload fails (item 3)", async () => {
    testUpload.mockImplementationOnce(async (stream) => {
      discardStream(stream);
      throw new Error("invalid_grant");
    });

    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/x" },
        { type: "file", name: "file", filename: "hello.txt", value: "hello world" },
      ])
    );

    expect(res.statusCode).toBe(500);
    expect(uploadedFiles()).toEqual([]);
  });

  it("cleans up the temp file when the path field is missing (item 4)", async () => {
    const res = await inject(
      buildMultipart([{ type: "file", name: "file", filename: "hello.txt", value: "hello world" }])
    );

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe("Missing path field");
    expect(uploadedFiles()).toEqual([]);
  });

  it("cleans up the first file's temp when a second file is rejected (item 5)", async () => {
    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/x" },
        { type: "file", name: "file1", filename: "file1.txt", value: "one" },
        { type: "file", name: "file2", filename: "file2.txt", value: "two" },
      ])
    );

    expect(res.statusCode).toBe(400);
    expect(uploadedFiles()).toEqual([]);
  });

  it("does not crash and still cleans up when the user record is missing (item 6)", async () => {
    prisma.user.findUnique.mockImplementation(async ({ where }) => {
      if (where.token === TEST_TOKEN) return { id: 1, username: TEST_USERNAME, role: "user" };
      return null; // user vanished from DB between auth and the upload lookup
    });

    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/x" },
        { type: "file", name: "file", filename: "hello.txt", value: "hello world" },
      ])
    );

    expect(res.statusCode).toBe(200);
    expect(uploadedFiles()).toEqual([]);
  });

  it("still returns success when removing the temp file fails after a successful upload (item 9)", async () => {
    const unlinkSpy = vi.spyOn(fs.promises, "unlink").mockRejectedValueOnce(new Error("EBUSY"));

    const res = await inject(
      buildMultipart([
        { type: "field", name: "path", value: "/x" },
        { type: "file", name: "file", filename: "hello.txt", value: "hello world" },
      ])
    );

    expect(res.statusCode).toBe(200);
    unlinkSpy.mockRestore();
  });

  it("handles two concurrent uploads with the same filename without corrupting either (item 2)", async () => {
    const payloadA = buildMultipart([
      { type: "field", name: "path", value: "/x" },
      { type: "file", name: "file", filename: "same.txt", value: "content-A" },
    ]);
    const payloadB = buildMultipart([
      { type: "field", name: "path", value: "/x" },
      { type: "file", name: "file", filename: "same.txt", value: "content-B" },
    ]);

    const [resA, resB] = await Promise.all([inject(payloadA), inject(payloadB)]);

    expect(resA.statusCode).toBe(200);
    expect(resB.statusCode).toBe(200);
    expect(uploadedFiles()).toEqual([]);
  });
});

describe("POST /v1/upload com token de conta de serviço", () => {
  const file = () =>
    buildMultipart([
      { type: "field", name: "path", value: "/configuration" },
      { type: "file", name: "file", filename: "bkp.tar.gz", value: "x" },
    ]);
  const send = (token) => {
    const p = file();
    return app.inject({ method: "POST", url: "/v1/upload", headers: { authorization: `Bearer ${token}`, "content-type": p.contentType }, payload: p.body });
  };

  it("sobe na pasta da conta de serviço e marca o último uso", async () => {
    const res = await send(SVC.token);
    expect(res.statusCode).toBe(200);
    expect(testUpload.mock.calls[0][2]).toBe("clientes/123-456-acme/configuration");
    await vi.waitFor(() => expect(prisma.serviceAccount.update).toHaveBeenCalled());
    const arg = prisma.serviceAccount.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 7 });
    expect(arg.data.lastUsedAt).toBeInstanceOf(Date);
  });

  it("pasta da conta é sempre um nível acima do path: não vira pasta irmã", async () => {
    const p = buildMultipart([
      { type: "field", name: "path", value: "-telecom/x" },
      { type: "file", name: "file", filename: "bkp.tar.gz", value: "x" },
    ]);
    const res = await app.inject({ method: "POST", url: "/v1/upload", headers: { authorization: `Bearer ${SVC.token}`, "content-type": p.contentType }, payload: p.body });
    expect(res.statusCode).toBe(200);
    expect(testUpload.mock.calls[0][2]).toBe("clientes/123-456-acme/-telecom/x");
  });

  it("conta revogada não sobe nada", async () => {
    const res = await send(REVOKED.token);
    expect(res.statusCode).toBe(401);
    expect(testUpload).not.toHaveBeenCalled();
  });

  it("token de serviço desconhecido e formatos quebrados dão 401", async () => {
    for (const t of [generateServiceToken().token, "uoe_svc_", "uoe_svc_abc"]) {
      const res = await send(t);
      expect(res.statusCode, t).toBe(401);
    }
    expect(testUpload).not.toHaveBeenCalled();
  });
});

describe("auditoria de upload", () => {
  beforeEach(() => audit.mockClear());
  const file = () => buildMultipart([{ type: "field", name: "path", value: "/configuration" }, { type: "file", name: "file", filename: "bkp.tar.gz", value: "abc" }]);
  const send = (token) => { const p = file(); return app.inject({ method: "POST", url: "/v1/upload", headers: { authorization: `Bearer ${token}`, "content-type": p.contentType }, payload: p.body }); };

  it("upload de central grava sucesso com o caminho", async () => {
    await send(SVC.token);
    expect(audited("upload")[0]).toMatchObject({ actorType: "service", actor: "svc:123-456-acme", ok: true, target: "clientes/123-456-acme/configuration", details: { filename: "bkp.tar.gz" } });
  });
  it("token recusado grava falha sem ator e sem o token", async () => {
    await send(REVOKED.token);
    await send("uoe_svc_abc");
    const [revoked, broken] = audited("upload");
    expect(revoked).toMatchObject({ actor: null, ok: false, details: { reason: "revoked", account: "velha" } });
    expect(broken).toMatchObject({ actor: null, ok: false, details: { reason: "invalid_token" } });
    expect(JSON.stringify(audit.mock.calls)).not.toContain(REVOKED.token);
  });
  it("erro no Drive grava falha", async () => {
    testUpload.mockRejectedValueOnce(new Error("drive caiu"));
    await send(SVC.token);
    expect(audited("upload")[0]).toMatchObject({ actor: "svc:123-456-acme", ok: false, details: { error: "drive caiu" } });
  });
});

describe("auditoria de upload: revisão final", () => {
  beforeEach(() => audit.mockClear());
  const body = (fields) => buildMultipart([...fields, { type: "file", name: "file", filename: "b.tgz", value: "x" }]);
  const post = (headers, p) => app.inject({ method: "POST", url: "/v1/upload", headers: { ...headers, "content-type": p.contentType }, payload: p.body });

  it("login de pessoa recusado (token velho) grava falha sem ator", async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    const res = await post({ authorization: `Bearer ${jwt.sign({ username: "central", role: "user" }, JWT_SECRET)}` }, body([{ type: "field", name: "path", value: "/c" }]));
    expect(res.statusCode).toBe(401);
    expect(audited("upload")[0]).toMatchObject({ actor: null, ok: false, details: { reason: "invalid_token" } });
  });
  it("sem token grava falha", async () => {
    await post({}, body([{ type: "field", name: "path", value: "/c" }]));
    expect(audited("upload")[0]).toMatchObject({ actor: null, ok: false, details: { reason: "no_token" } });
  });
  it("upload sem path grava falha com o ator", async () => {
    const res = await post({ authorization: `Bearer ${SVC.token}` }, body([]));
    expect(res.statusCode).toBe(400);
    expect(audited("upload")[0]).toMatchObject({ actor: "svc:123-456-acme", ok: false, details: { reason: "missing_path", filename: "b.tgz" } });
  });
});
