// server/test/shared/ids/cnpj.test.ts
import { describe, expect, it } from 'vitest';
import { cnpjBase, formatCnpj, isValidCnpj, normalizeCnpj } from '../../../src/shared/ids/cnpj.js';

describe('isValidCnpj', () => {
  it.each(['12345678000195', '11222333000181', '12.345.678/0001-95'])('accepts %s', (c) => {
    expect(isValidCnpj(c)).toBe(true);
  });

  it.each([
    '12345678000190', // wrong check digits (correct is ...0195)
    '11111111111111',
    '00000000000000',
    '1234567800019',
    '123456780001955',
    'abcdefghijklmn',
    '',
  ])('rejects %j', (c) => {
    expect(isValidCnpj(c)).toBe(false);
  });
});

describe('CNPJ formatting', () => {
  it('normalizes to digits only', () => {
    expect(normalizeCnpj('12.345.678/0001-95')).toBe('12345678000195');
  });
  it('formats as 00.000.000/0000-00', () => {
    expect(formatCnpj('12345678000195')).toBe('12.345.678/0001-95');
  });
  it('refuses to format anything but 14 digits', () => {
    expect(() => formatCnpj('123')).toThrow(RangeError);
  });
  it('returns the 8-digit base', () => {
    expect(cnpjBase('12345678000195')).toBe('12345678');
  });
});
