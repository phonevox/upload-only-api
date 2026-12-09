import fs from "fs";
import path from "path";
import crypto from "crypto";
import { pipeline } from "stream/promises";
import { prisma } from "../../prisma/client.js";
import { auditReq } from "../../services/v1/audit/request.js";
import { testUpload } from "../../services/v1/upload.service.js";
import { publishEvent } from "../../utils/events/index.js";

export async function uploadFile(req, res) {
  if (!req.isMultipart()) {
    auditReq(req, 'upload', { ok: false, details: { reason: 'bad_multipart' } });
    req.logger.debug("Expected multipart/form-data");
    return res.status(400).send({ error: "Expected multipart/form-data" });
  }

  const parts = req.parts();
  let fileCount = 0;
  const fields = {};
  let tmpFilePath = null;
  let filename = null;
  // upload recusado antes do Drive: também entra na auditoria (central com path quebrado falha toda noite)
  const refuse = (reason, extra = {}) =>
    auditReq(req, 'upload', { target: fields.path ?? null, ok: false, details: { reason, filename, ...extra } });

  const uploadDir = process.env.TMP_UPLOAD_DIR
    ? path.resolve(process.env.TMP_UPLOAD_DIR)
    : path.join(process.cwd(), "uploads");

  await fs.promises.mkdir(uploadDir, { recursive: true });

  const cleanupTmpFile = async () => {
    if (!tmpFilePath) return;
    try {
      await fs.promises.unlink(tmpFilePath);
      req.logger.debug(`Temporary file removed: ${tmpFilePath}`);
    } catch (err) {
      if (err.code !== "ENOENT") {
        req.logger.warn(`Failed to remove temporary file: ${tmpFilePath} - ${err.message}`);
      }
    }
  };

  try {
    try {
      for await (const part of parts) {
        if (part.file) {
          fileCount++;
          if (fileCount > 1) {
            await part.toBuffer();
            throw new Error("Expected single file, but multiple files uploaded");
          }

          filename = path.basename(part.filename);
          if (!filename || filename === "." || filename === "..") {
            throw new Error("Invalid filename");
          }
          tmpFilePath = path.join(uploadDir, `${crypto.randomUUID()}-${filename}.tmp`);

          let uploaded = 0;
          const total = Number(req.headers["content-length"]) || null;
          part.file.on("data", (chunk) => {
            uploaded += chunk.length;
            const progress = total ? `${uploaded}/${total} bytes (${((uploaded / total) * 100).toFixed(2)}%)` : `${uploaded} bytes`;
            req.logger.debug(`Progress: ${progress}`);
          });

          await pipeline(part.file, fs.createWriteStream(tmpFilePath));
          req.logger.debug("File received (stream end)");
        } else {
          fields[part.fieldname] = part.value;
        }
      }
    } catch (err) {
      req.logger.debug(err.message);
      await cleanupTmpFile();
      refuse('bad_request', { error: err.message });
      return res.status(400).send({ error: err.message });
    }

    if (fileCount === 0) {
      refuse('no_file');
      return res.status(400).send({ error: "No file uploaded" });
    }

    let uploadPath = fields.path;
    if (!uploadPath) {
      refuse('missing_path');
      await cleanupTmpFile();
      return res.status(400).send({ error: "Missing path field" });
    }

    req.logger.trace("Username: " + req.user.username);
    // root_path já vem da autenticação (pessoa ou conta de serviço)
    const rootPath = req.user.root_path;
    if (rootPath && req.user.kind === 'service') {
      // conta de serviço: o path fica sempre DENTRO da pasta (root "a/acme" + "-x" não vira "a/acme-x")
      uploadPath = [...rootPath.split('/'), ...uploadPath.split('/')].filter(Boolean).join('/');
    } else if (rootPath) {
      // pessoa: concatenação de sempre, para não mudar o destino das centrais já configuradas
      req.logger.trace(`User root path: ${rootPath}`);
      uploadPath = rootPath + uploadPath;
    } else {
      req.logger.debug(`User root path not found for '${req.user.username}'`);
    }
    req.logger.debug(`Prepared upload path: ${uploadPath}`);

    publishEvent("upload.started", { username: req.user.username, filename, path: uploadPath });

    const size = (await fs.promises.stat(tmpFilePath).catch(() => null))?.size ?? null;
    let result;
    try {
      result = await testUpload(fs.createReadStream(tmpFilePath), filename, uploadPath);
    } catch (err) {
      auditReq(req, 'upload', { target: uploadPath, ok: false, details: { filename, size, error: err?.message || String(err) } });
      throw err;
    }
    auditReq(req, 'upload', { target: uploadPath, details: { filename, size } });

    publishEvent("upload.completed", { username: req.user.username, filename, path: uploadPath, result });
    if (req.user.kind === 'service') {
      // "último backup" da central; não atrasa nem derruba o upload
      prisma.serviceAccount.update({ where: { id: req.user.id }, data: { lastUsedAt: new Date() } })
        .catch((err) => req.logger.warn(`Falha ao marcar lastUsedAt da conta de serviço ${req.user.id}: ${err?.message || err}`));
    }

    // cleaned up before responding so the temp file is guaranteed gone by the time
    // the client sees a 200 (fastify can finish sending the reply before code after
    // res.send() in this same handler finishes running)
    await cleanupTmpFile();
    return res.send({ message: "File uploaded", result });
  } finally {
    await cleanupTmpFile();
  }
}
