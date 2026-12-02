import { sql } from 'drizzle-orm';
import pino from 'pino';
import { testDatabaseUrl } from '../../src/shared/config/database-urls.js';
import { type Database, type DbHandle, createDb } from '../../src/shared/db/client.js';
import { EventBus } from '../../src/shared/events/event-bus.js';
import type { ModuleDeps } from '../../src/shared/module.js';
import { FakeClock } from './fake-clock.js';
import { TEST_ENCRYPTION_KEY_B64, testConfig } from './config.js';

export { testConfig } from './config.js';

/** Same 32 bytes as TEST_ENCRYPTION_KEY_B64 (`Buffer.alloc(32, 7)`). */
export const TEST_ENCRYPTION_KEY = Buffer.from(TEST_ENCRYPTION_KEY_B64, 'base64');

let handle: DbHandle | undefined;

/** Lazy singleton pool on the test database (one per test file). */
export function testDb(): Database {
  handle ??= createDb(testDatabaseUrl());
  return handle.db;
}

export async function closeTestDb(): Promise<void> {
  if (!handle) return;
  const current = handle;
  handle = undefined;
  await current.close();
}

/** Truncates every table in schema `public` (identity restarted). No-op when there are none. */
export async function resetDb(): Promise<void> {
  const db = testDb();
  const result = await db.execute(sql`select tablename from pg_tables where schemaname = 'public'`);
  const names = result.rows.map((row) => String((row as { tablename: string }).tablename));
  if (names.length === 0) return;
  const list = names.map((name) => `"${name.replace(/"/g, '""')}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE ${list} RESTART IDENTITY CASCADE`));
}

/** Module dependencies for tests: test DB, test config, FakeClock, fresh EventBus, silent logger. */
export function testDeps(overrides: Partial<ModuleDeps> = {}): ModuleDeps {
  return {
    db: testDb(),
    config: testConfig(),
    clock: new FakeClock(),
    eventBus: new EventBus(),
    logger: pino({ level: 'silent' }),
    ...overrides,
  };
}
