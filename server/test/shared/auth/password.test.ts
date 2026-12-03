import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../../src/shared/auth/password.js';

describe('password hashing', () => {
  it('produces an argon2id hash that verifies the original password', async () => {
    const hash = await hashPassword('senha-forte-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'senha-forte-123')).toBe(true);
  });
  it('rejects a wrong password', async () => {
    const hash = await hashPassword('senha-forte-123');
    expect(await verifyPassword(hash, 'senha-errada-123')).toBe(false);
  });
  it('salts every hash', async () => {
    expect(await hashPassword('abc-123-xyz')).not.toBe(await hashPassword('abc-123-xyz'));
  });
  it('returns false instead of throwing for a malformed hash', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});
