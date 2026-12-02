// server/test/shared/ids/uf.test.ts
import { describe, expect, it } from 'vitest';
import { UF_IBGE_CODES, isUf } from '../../../src/shared/ids/uf.js';

describe('UF_IBGE_CODES', () => {
  it('matches the full IBGE table (27 federative units)', () => {
    expect(UF_IBGE_CODES).toEqual({
      RO: 11,
      AC: 12,
      AM: 13,
      RR: 14,
      PA: 15,
      AP: 16,
      TO: 17,
      MA: 21,
      PI: 22,
      CE: 23,
      RN: 24,
      PB: 25,
      PE: 26,
      AL: 27,
      SE: 28,
      BA: 29,
      MG: 31,
      ES: 32,
      RJ: 33,
      SP: 35,
      PR: 41,
      SC: 42,
      RS: 43,
      MS: 50,
      MT: 51,
      GO: 52,
      DF: 53,
    });
  });
});

describe('isUf', () => {
  it.each(['SP', 'DF', 'TO'])('accepts %s', (v) => expect(isUf(v)).toBe(true));
  it.each(['sp', 'XX', '', 'BR'])('rejects %j', (v) => expect(isUf(v)).toBe(false));
});
