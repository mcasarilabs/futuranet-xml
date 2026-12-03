import { describe, expect, it } from 'vitest';
import { isValidAccessKey, isValidCnpj, normalizeDigits } from './ids';

const KEY = '35261198765432000198550010004829101123456780';

describe('ids', () => {
  it('normalizeDigits keeps only digits', () => {
    expect(normalizeDigits('12.345.678/0001-95')).toBe('12345678000195');
  });
  it('accepts a CNPJ with valid check digits, masked or not', () => {
    expect(isValidCnpj('12345678000195')).toBe(true);
    expect(isValidCnpj('12.345.678/0002-76')).toBe(true);
  });
  it('rejects wrong check digits, repeated digits and wrong length', () => {
    expect(isValidCnpj('12345678000190')).toBe(false);
    expect(isValidCnpj('11111111111111')).toBe(false);
    expect(isValidCnpj('1234567800019')).toBe(false);
  });
  it('accepts a 44-digit access key with a valid mod-11 digit', () => {
    expect(isValidAccessKey(KEY)).toBe(true);
    expect(isValidAccessKey('3526 1198 7654 3200 0198 5500 1000 4829 1011 2345 6780')).toBe(true);
  });
  it('rejects an access key with a wrong check digit', () => {
    expect(isValidAccessKey(KEY.slice(0, 43) + '1')).toBe(false);
  });
  it('rejects access keys that are not 44 digits', () => {
    expect(isValidAccessKey(KEY.slice(0, 43))).toBe(false);
    expect(isValidAccessKey('')).toBe(false);
  });
});
