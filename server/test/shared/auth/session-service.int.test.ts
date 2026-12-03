import { createHash } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { SessionService } from '../../../src/shared/auth/session-service.js';
import { sessions } from '../../../src/shared/db/tables/sessions.js';
import { users } from '../../../src/shared/db/tables/users.js';
import { tenants } from '../../../src/shared/db/tables/tenants.js';
import type { AppConfig } from '../../../src/shared/config/env.js';
import { FakeClock } from '../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { createTenant } from '../../support/factories.js';

const db = testDb();
const config = { sessionIdleHours: 12 } as AppConfig;
afterAll(async () => {
  await closeTestDb();
});

async function seedUser() {
  const tenant = await createTenant(db, { name: 'Acme' });
  const [u] = await db
    .insert(users)
    .values({
      tenantId: tenant.id,
      kind: 'CUSTOMER',
      email: 'ana@acme.com.br',
      passwordHash: 'x',
      name: 'Ana',
      role: 'admin',
    })
    .returning();
  return { tenant, user: u! };
}

describe('SessionService', () => {
  let clock: FakeClock;
  let service: SessionService;
  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock();
    service = new SessionService(db, clock, config);
  });

  it('creates a 32-byte base64url token and stores only its sha256 hex', async () => {
    const { user } = await seedUser();
    const { token, expiresAt } = await service.create(user.id);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt.toISOString()).toBe('2026-11-28T00:00:00.000Z');
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(row!.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(row!.tokenHash).not.toContain(token);
  });

  it('resolves the AuthUser for a valid token', async () => {
    const { tenant, user } = await seedUser();
    const { token } = await service.create(user.id);
    expect(await service.resolve(token)).toEqual({
      id: user.id,
      kind: 'CUSTOMER',
      tenantId: tenant.id,
      role: 'admin',
      name: 'Ana',
      email: 'ana@acme.com.br',
    });
  });

  it('slides the 12 h idle expiry on every resolve and expires after 12 h idle', async () => {
    const { user } = await seedUser();
    const { token } = await service.create(user.id);
    clock.advanceMinutes(11 * 60);
    expect(await service.resolve(token)).not.toBeNull();
    clock.advanceMinutes(11 * 60);
    expect(await service.resolve(token)).not.toBeNull();
    clock.advanceMinutes(12 * 60 + 1);
    expect(await service.resolve(token)).toBeNull();
  });

  it('returns null after revoke, for unknown tokens, disabled users and suspended tenants', async () => {
    const { tenant, user } = await seedUser();
    const a = await service.create(user.id);
    await service.revoke(a.token);
    expect(await service.resolve(a.token)).toBeNull();
    expect(await service.resolve('unknown-token')).toBeNull();

    const b = await service.create(user.id);
    await db.update(users).set({ disabledAt: clock.now() }).where(eq(users.id, user.id));
    expect(await service.resolve(b.token)).toBeNull();

    await db.update(users).set({ disabledAt: null }).where(eq(users.id, user.id));
    const c = await service.create(user.id);
    await db.update(tenants).set({ suspendedAt: clock.now() }).where(eq(tenants.id, tenant.id));
    expect(await service.resolve(c.token)).toBeNull();
  });
});
