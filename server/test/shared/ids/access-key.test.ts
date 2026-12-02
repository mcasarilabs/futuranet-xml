// server/test/shared/ids/access-key.test.ts
import { describe, expect, it } from 'vitest';
import {
  accessKeyCheckDigit,
  isValidAccessKey,
  normalizeAccessKey,
} from '../../../src/shared/ids/access-key.js';

// cUF 35 | AAMM 2611 | CNPJ 11222333000181 | mod 55 | serie 001 | nNF 000482910 | tpEmis 1 | cNF 12345678 | DV 1
const KEY = '35261111222333000181550010004829101123456781';

describe('access key', () => {
  it('accepts the fixture key (DV 1)', () => {
    expect(isValidAccessKey(KEY)).toBe(true);
  });

  it('computes DV = 1 for the first 43 digits', () => {
    expect(accessKeyCheckDigit(KEY.slice(0, 43))).toBe(1);
  });

  it.each([
    '35261111222333000181550010004829121100000000', // remainder 1 -> DV 0
    '35261111222333000181550010004829121100000050', // remainder 0 -> DV 0
  ])('uses DV 0 when the remainder is 0 or 1 (%s)', (key) => {
    expect(isValidAccessKey(key)).toBe(true);
  });

  it('normalizes spaced input', () => {
    const spaced = '3526 1111 2223 3300 0181 5500 1000 4829 1011 2345 6781';
    expect(normalizeAccessKey(spaced)).toBe(KEY);
    expect(isValidAccessKey(spaced)).toBe(true);
  });

  it.each([
    '35261111222333000181550010004829101123456780', // wrong DV
    KEY.slice(0, 43),
    `${KEY}0`,
    'NFe35261111222333000181550010004829101123456781'.slice(0, 44).replace(/\d/g, 'x'),
  ])('rejects %j', (key) => {
    expect(isValidAccessKey(key)).toBe(false);
  });
});
