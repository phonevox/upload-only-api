import { readFileSync } from 'node:fs';
import { google } from 'googleapis';
import { sleep } from './util.js';

/**
 * O que o rotator precisa do Drive (interface pequena para facilitar testes):
 *  listSubfolders(parentId) -> [{ id, name }]           subpastas diretas, fora da lixeira
 *  listFiles(folderId)      -> [{ id, name, createdTime }] arquivos diretos, paginação completa
 *  deleteFile(fileId)       -> exclusão PERMANENTE (não vai para a lixeira)
 */

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SCOPES = ['https://www.googleapis.com/auth/drive'];

function statusOf(err) {
  const status = err?.response?.status ?? err?.status ?? Number(err?.code);
  return Number.isFinite(status) ? status : undefined;
}

/** Retry com backoff para limites de taxa e erros transitórios do Drive. */
async function withRetry(fn, attempts = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const status = statusOf(err);
      const retryable = status === 429 || (status !== undefined && status >= 500);
      if (!retryable || i >= attempts) throw err;
      await sleep(500 * 2 ** (i - 1));
    }
  }
}

/**
 * Service account (ROTATOR_GOOGLE_SERVICE_ACCOUNT_FILE/JSON), se definida.
 * Senão, usa a mesma credencial OAuth do upload (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN),
 * que precisa do escopo completo https://www.googleapis.com/auth/drive para listar e apagar.
 */
export function createAuth(env = process.env) {
  const saFile = env.ROTATOR_GOOGLE_SERVICE_ACCOUNT_FILE;
  const saJson = env.ROTATOR_GOOGLE_SERVICE_ACCOUNT_JSON;
  if (saFile || saJson) {
    const key = JSON.parse(saJson || readFileSync(saFile, 'utf8'));
    if (key.type !== 'service_account' || !key.client_email || !key.private_key) {
      throw new Error('Credencial de service account inválida (esperado type, client_email e private_key)');
    }
    return new google.auth.JWT({ email: key.client_email, key: key.private_key, scopes: SCOPES });
  }
  const client = new google.auth.OAuth2(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);
  client.setCredentials({ refresh_token: env.GOOGLE_REFRESH_TOKEN });
  return client;
}

export class GoogleDriveGateway {
  constructor(drive) {
    this.drive = drive;
  }

  static fromEnv(env = process.env) {
    return new GoogleDriveGateway(google.drive({ version: 'v3', auth: createAuth(env) }));
  }

  async list(q) {
    const out = [];
    let pageToken;
    do {
      const res = await withRetry(() =>
        this.drive.files.list({
          q,
          pageSize: 1000,
          pageToken,
          fields: 'nextPageToken, files(id, name, createdTime)',
          corpora: 'allDrives',
          includeItemsFromAllDrives: true,
          supportsAllDrives: true,
        }),
      );
      out.push(...(res.data.files ?? []));
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return out;
  }

  async listSubfolders(parentId) {
    const files = await this.list(`'${parentId}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`);
    return files.map((f) => ({ id: f.id, name: f.name ?? '' }));
  }

  async listFiles(folderId) {
    const files = await this.list(`'${folderId}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`);
    return files.map((f) => ({ id: f.id, name: f.name ?? '', createdTime: f.createdTime ?? '' }));
  }

  async deleteFile(fileId) {
    await withRetry(() => this.drive.files.delete({ fileId, supportsAllDrives: true }));
  }
}
