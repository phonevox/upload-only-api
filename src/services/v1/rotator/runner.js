import { randomUUID } from 'node:crypto';
import { errorMessage } from './util.js';

/**
 * Garante uma execução por vez. O histórico não fica aqui: cada mudança de estado
 * vai para `persist(record)`, em ordem.
 * RunRecord:
 *   { status: 'running', runId, source, dryRun, startedAt }
 *   { status: 'completed', runId, source, dryRun, startedAt, finishedAt, result }
 *   { status: 'failed', runId, source, dryRun, startedAt, finishedAt, error }
 */
export class RunManager {
  /**
   * exec: ({ dryRun, runId }) => Promise<resultado>
   * masterDryRun: ROTATOR_DRY_RUN do env. Nada vindo da API consegue contorná-lo.
   * persist: (record) => Promise. Falha ao salvar é logada e não derruba a execução.
   */
  constructor(exec, masterDryRun, log, persist = async () => {}) {
    this.exec = exec;
    this.masterDryRun = masterDryRun;
    this.log = log;
    this.persist = persist;
    this.current = undefined;
    this.saving = Promise.resolve();
  }

  /** Salva em fila: o registro final nunca chega antes do inicial. */
  save(record) {
    this.saving = this.saving
      .then(() => this.persist(record))
      .catch((err) => this.log.error({ runId: record.runId, err: errorMessage(err) }, 'falha ao salvar execução'));
    return this.saving;
  }

  /** source: 'cron' | 'http'. forceDryRun só pode tornar a execução MAIS restrita. */
  start(source, forceDryRun = false) {
    if (this.current) {
      this.log.warn({ runId: this.current.runId, source }, 'já existe uma execução em andamento');
      return { accepted: false, runId: this.current.runId };
    }
    const runId = randomUUID();
    const dryRun = this.masterDryRun || forceDryRun;
    const base = { runId, source, dryRun, startedAt: new Date().toISOString() };
    this.current = { status: 'running', ...base };
    this.save(this.current);

    // new Promise(...) chama exec na hora e também captura erro síncrono
    const done = new Promise((resolve) => resolve(this.exec({ dryRun, runId })))
      .then((result) => ({ status: 'completed', ...base, finishedAt: result.finishedAt, result }))
      .catch((err) => {
        this.log.error({ runId, err: errorMessage(err) }, 'execução falhou');
        return { status: 'failed', ...base, finishedAt: new Date().toISOString(), error: errorMessage(err) };
      })
      .then((record) => {
        this.current = undefined;
        return this.save(record);
      });

    return { accepted: true, runId, dryRun, done };
  }

  get running() {
    return this.current !== undefined;
  }
}
