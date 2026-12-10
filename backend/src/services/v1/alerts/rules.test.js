import { describe, it, expect } from 'vitest';
import { buildAlerts, isPrivateIp, localClock, alertsEmbed } from './rules.js';

const now = new Date('2026-12-10T12:00:00Z');
const h = (n) => new Date(now.getTime() - n * 3600_000);
const acc = (name, o = {}) => ({ name, displayName: null, createdAt: h(1000), lastUsedAt: h(1), revokedAt: null, ...o });
const up = (name, ip, hoursAgo = 2) => ({ actor: `svc:${name}`, ip, at: h(hoursAgo) });
const cfg = { staleHours: 48, ipWindowDays: 7 };

describe('central sem backup', () => {
  it('passou do limite, ou nunca enviou depois de criada há mais que o limite', () => {
    const { stale } = buildAlerts({ now, ...cfg, uploads: [], accounts: [
      acc('ok', { lastUsedAt: h(47) }),
      acc('parada', { lastUsedAt: h(49) }),
      acc('nunca', { lastUsedAt: null, createdAt: h(60) }),
      acc('recem-criada', { lastUsedAt: null, createdAt: h(5) }),
      acc('revogada', { lastUsedAt: h(500), revokedAt: h(400) }),
    ] });
    expect(stale.map((s) => [s.name, s.never])).toEqual([['parada', false], ['nunca', true]]);
  });
});

describe('central enviando de mais de um IP', () => {
  it('conta IPs públicos distintos na janela; ignora internos e o que é velho', () => {
    const { multiIp } = buildAlerts({ now, ...cfg, accounts: [acc('a'), acc('b'), acc('c')], uploads: [
      up('a', '189.1.1.1'), up('a', '200.2.2.2'), up('a', '189.1.1.1'),
      up('b', '189.9.9.9'), up('b', '172.27.0.4'), // IP do nginx (antes da correção): ignorado
      up('c', '201.1.1.1'), up('c', '201.2.2.2', 24 * 8), // fora da janela de 7 dias
    ] });
    expect(multiIp).toEqual([{ name: 'a', displayName: null, ips: ['189.1.1.1', '200.2.2.2'] }]);
  });
  it('central revogada não alerta', () => {
    const { multiIp } = buildAlerts({ now, ...cfg, accounts: [acc('a', { revokedAt: h(1) })], uploads: [up('a', '1.1.1.1'), up('a', '2.2.2.2')] });
    expect(multiIp).toEqual([]);
  });
});

describe('isPrivateIp', () => {
  it('reconhece faixas internas, IPv6 local e IPv4 mapeado', () => {
    for (const ip of ['10.0.1.5', '172.16.0.1', '172.31.255.1', '192.168.0.10', '127.0.0.1', '::1', 'fd00::1', '::ffff:172.27.0.4', null, ''])
      expect(isPrivateIp(ip), String(ip)).toBe(true);
    for (const ip of ['189.124.85.75', '172.32.0.1', '8.8.8.8', '2804:14c::1', '::ffff:189.1.1.1'])
      expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe('localClock', () => {
  it('dia e hora no fuso informado', () => {
    expect(localClock(new Date('2026-12-10T02:30:00Z'), 'America/Sao_Paulo')).toEqual({ day: '2026-12-09', time: '23:30' });
  });
});

describe('alertsEmbed', () => {
  it('resume as duas listas; sem alerta, diz que está tudo certo', () => {
    const e = alertsEmbed({ stale: [{ name: 'parada', displayName: 'Parada SA', lastUsedAt: h(49), never: false }], multiIp: [{ name: 'a', displayName: null, ips: ['1.1.1.1', '2.2.2.2'] }] }, { ...cfg, now, timezone: 'America/Sao_Paulo' });
    const text = JSON.stringify(e);
    expect(text).toContain('Parada SA');
    expect(text).toContain('1.1.1.1');
    expect(alertsEmbed({ stale: [], multiIp: [] }, { ...cfg, now, timezone: 'America/Sao_Paulo' }).description).toMatch(/nenhum alerta/i);
  });
});
