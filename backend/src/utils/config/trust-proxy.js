/**
 * De quem a API aceita o X-Forwarded-For para saber o IP do cliente (auditoria e logs).
 * TRUST_PROXY vazio: ninguém (req.ip = quem conectou). No compose, a API só é alcançada pelo
 * nginx do painel, numa rede privada: "uniquelocal" (faixas privadas) basta.
 * Aceita o formato do Fastify/proxy-addr: "uniquelocal", "loopback", IPs e CIDRs separados por vírgula.
 */
export function trustProxyFrom(env = process.env) {
  const v = env.TRUST_PROXY?.trim()
  return v ? v : false
}
