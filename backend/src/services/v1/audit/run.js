const count = (v) => (Array.isArray(v) ? v.length : v)

/**
 * Evento de auditoria do fim de uma execução do rotator.
 * "ok" só quando concluiu sem nenhuma falha: pasta que não listou ou arquivo que não apagou conta como falha,
 * mesmo a execução tendo terminado (é o que o "só falhas" precisa mostrar).
 */
export function runAuditEvent({ runId, status, dryRun, result, error }) {
  const falhas = result ? count(result.failures) ?? 0 : 0
  return {
    actorType: 'system',
    actor: 'system',
    action: 'rotator.run',
    target: runId,
    ok: status === 'completed' && !falhas,
    details: {
      runId, status, dryRun,
      ...(result && { pastas: count(result.rotables), vencidos: count(result.expired), apagados: result.deletedCount, falhas }),
      ...(error && { error }),
    },
  }
}
