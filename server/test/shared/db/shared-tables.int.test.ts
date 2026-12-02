import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { tenants } from '../../../src/shared/db/tables/tenants.js';
import { tenantSettings } from '../../../src/shared/db/tables/tenant-settings.js';
import { users } from '../../../src/shared/db/tables/users.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

async function tableNames(): Promise<string[]> {
  const r = await db.execute(
    sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
  );
  return r.rows.map((row) => String(row.table_name));
}

describe('shared tables', () => {
  it('exist with snake_case names', async () => {
    expect(await tableNames()).toEqual(
      expect.arrayContaining(['notifications', 'sessions', 'tenant_settings', 'tenants', 'users']),
    );
  });

  it('defaults tenant_settings.manual_ciencia to false', async () => {
    const [tenant] = await db.insert(tenants).values({ name: 'Acme' }).returning();
    await db.insert(tenantSettings).values({ tenantId: tenant!.id });
    const [row] = await db.select().from(tenantSettings);
    expect(row!.manualCiencia).toBe(false);
  });

  it('rejects a PLATFORM user that has a tenant', async () => {
    const [tenant] = await db.insert(tenants).values({ name: 'Acme' }).returning();
    // Drizzle wraps the driver error: the violated constraint name is in `cause`.
    const error = await db
      .insert(users)
      .values({
        tenantId: tenant!.id,
        kind: 'PLATFORM',
        email: 'p@futuranet.com.br',
        passwordHash: 'x',
        name: 'P',
        role: 'admin',
      })
      .then(
        () => null,
        (e: unknown) => e as { cause?: { message?: string } },
      );
    expect(error?.cause?.message).toMatch(/users_kind_tenant_chk/);
  });

  it('enforces a unique email', async () => {
    await db
      .insert(users)
      .values({ tenantId: null, kind: 'PLATFORM', email: 'a@b.com', passwordHash: 'x', name: 'A' });
    await expect(
      db.insert(users).values({
        tenantId: null,
        kind: 'PLATFORM',
        email: 'a@b.com',
        passwordHash: 'y',
        name: 'B',
      }),
    ).rejects.toThrow();
  });
});
