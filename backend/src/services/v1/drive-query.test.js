import { describe, expect, it } from 'vitest';
import { driveQueryString } from './drive-query.js';

describe('driveQueryString', () => {
  it('nome comum não muda', () => expect(driveQueryString('123-456-acme')).toBe('123-456-acme'));
  it("escapa aspas e barra invertida: o nome não vira parte da query", () => {
    expect(driveQueryString("x' or name='vitima")).toBe("x\\' or name=\\'vitima");
    expect(driveQueryString('a\\b')).toBe('a\\\\b');
  });
});
