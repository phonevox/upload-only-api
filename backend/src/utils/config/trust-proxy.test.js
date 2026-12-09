import { describe, it, expect } from 'vitest'
import Fastify from 'fastify'
import { trustProxyFrom } from './trust-proxy.js'

async function ipSeen(trust, { remoteAddress, xff }) {
  const app = Fastify({ trustProxy: trustProxyFrom({ TRUST_PROXY: trust }) })
  app.get('/', (req) => ({ ip: req.ip }))
  const res = await app.inject({ url: '/', remoteAddress, headers: xff ? { 'x-forwarded-for': xff } : {} })
  return res.json().ip
}

describe('IP do cliente atrás do nginx do painel', () => {
  it('sem TRUST_PROXY: o IP de quem conectou (comportamento antigo)', async () => {
    expect(trustProxyFrom({})).toBe(false)
    expect(await ipSeen(undefined, { remoteAddress: '172.27.0.4', xff: '189.124.85.75' })).toBe('172.27.0.4')
  })
  it('vindo do nginx (rede privada): usa o IP real do X-Forwarded-For', async () => {
    expect(await ipSeen('uniquelocal', { remoteAddress: '172.27.0.4', xff: '189.124.85.75, 189.124.85.75' })).toBe('189.124.85.75')
  })
  it('não dá para forjar: o IP mais à direita que não é proxy vence', async () => {
    expect(await ipSeen('uniquelocal', { remoteAddress: '172.27.0.4', xff: '1.2.3.4, 189.124.85.75' })).toBe('189.124.85.75')
  })
  it('conexão direta de fora da rede privada: ignora o cabeçalho', async () => {
    expect(await ipSeen('uniquelocal', { remoteAddress: '8.8.8.8', xff: '1.2.3.4' })).toBe('8.8.8.8')
  })
})
