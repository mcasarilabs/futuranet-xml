import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { integer, pgTable } from 'drizzle-orm/pg-core';
import { TEST_ENCRYPTION_KEY, closeTestDb, resetDb, testConfig, testDb } from '../../support/db.js';
import { testDatabaseUrl } from '../../../src/shared/config/database-urls.js';

const casingProbe = pgTable('casing_probe', { someValue: integer().notNull() });

afterAll(async () => {
  await testDb().execute(sql`drop table if exists casing_probe`);
  await closeTestDb();
});

describe('db client', () => {
  it('maps camelCase properties to snake_case columns', async () => {
    const db = testDb();
    await db.execute(sql`create table if not exists casing_probe (some_value int not null)`);
    await db.insert(casingProbe).values({ someValue: 42 });
    const rows = await db.execute(sql`select some_value from casing_probe`);
    expect(rows.rows).toEqual([{ some_value: 42 }]);
    expect(await db.select().from(casingProbe)).toEqual([{ someValue: 42 }]);
  });

  it('resetDb truncates every public table', async () => {
    const db = testDb();
    await db.insert(casingProbe).values({ someValue: 1 });
    await resetDb();
    const rows = await db.execute(sql`select count(*)::int as n from casing_probe`);
    expect(rows.rows[0]).toEqual({ n: 0 });
  });

  it('testConfig points at the test database with the test key', () => {
    const config = testConfig();
    expect(config.databaseUrl).toBe(testDatabaseUrl());
    expect(config.encryptionKey.equals(TEST_ENCRYPTION_KEY)).toBe(true);
    expect([
      config.lockMinutes,
      config.windowMinutes,
      config.pointQuotaPerHour,
      config.recoveryQuotaPerHour,
    ]).toEqual([65, 65, 18, 15]);
  });
});
