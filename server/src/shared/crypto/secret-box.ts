import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_ERROR = 'APP_ENCRYPTION_KEY must be 32 bytes encoded as base64';

function assertKey(key: Buffer): void {
  if (key.length !== KEY_LENGTH) throw new Error(KEY_ERROR);
}

/** Decodes APP_ENCRYPTION_KEY. Error messages never include the key itself. */
export function parseEncryptionKey(base64: string): Buffer {
  const value = base64.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error(KEY_ERROR);
  const key = Buffer.from(value, 'base64');
  assertKey(key);
  return key;
}

/** AES-256-GCM. Layout: iv(12) ‖ ciphertext ‖ authTag(16). */
export function encryptSecret(plain: Buffer, key: Buffer): Buffer {
  assertKey(key);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, ciphertext, cipher.getAuthTag()]);
}

/** Throws when the blob is malformed, tampered with, or the key is wrong. */
export function decryptSecret(blob: Buffer, key: Buffer): Buffer {
  assertKey(key);
  if (blob.length < IV_LENGTH + TAG_LENGTH) throw new Error('encrypted secret is too short');
  const iv = blob.subarray(0, IV_LENGTH);
  const tag = blob.subarray(blob.length - TAG_LENGTH);
  const ciphertext = blob.subarray(IV_LENGTH, blob.length - TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
