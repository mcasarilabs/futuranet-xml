// server/test/shared/crypto/secret-box.test.ts
import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  parseEncryptionKey,
} from '../../../src/shared/crypto/secret-box.js';

const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 9);
const PLAIN = Buffer.from('senha-do-certificado', 'utf8');

describe('parseEncryptionKey', () => {
  it('accepts base64 of exactly 32 bytes', () => {
    expect(parseEncryptionKey(KEY.toString('base64'))).toEqual(KEY);
  });

  it.each([
    Buffer.alloc(31).toString('base64'),
    Buffer.alloc(33).toString('base64'),
    'not base64!',
  ])('rejects %j', (value) => {
    expect(() => parseEncryptionKey(value)).toThrow();
  });
});

describe('encryptSecret / decryptSecret', () => {
  it('round-trips', () => {
    expect(decryptSecret(encryptSecret(PLAIN, KEY), KEY)).toEqual(PLAIN);
  });

  it('lays out iv(12) || ciphertext || tag(16)', () => {
    expect(encryptSecret(PLAIN, KEY)).toHaveLength(12 + PLAIN.length + 16);
  });

  it('uses a random IV (same input encrypts differently)', () => {
    expect(encryptSecret(PLAIN, KEY).equals(encryptSecret(PLAIN, KEY))).toBe(false);
  });

  it('detects tampering', () => {
    const blob = encryptSecret(PLAIN, KEY);
    blob[14] = (blob[14] ?? 0) ^ 0xff;
    expect(() => decryptSecret(blob, KEY)).toThrow();
  });

  it('fails with the wrong key', () => {
    expect(() => decryptSecret(encryptSecret(PLAIN, KEY), OTHER_KEY)).toThrow();
  });

  it('rejects a blob shorter than iv + tag', () => {
    expect(() => decryptSecret(Buffer.alloc(27), KEY)).toThrow();
  });
});
