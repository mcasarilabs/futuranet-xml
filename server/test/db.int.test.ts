import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { testDatabaseUrl } from '../src/shared/config/database-urls.js';
import { createDb } from '../src/shared/db/client.js';

describe('test database', () => {
  const handle = createDb(testDatabaseUrl());

  afterAll(async () => {
    await handle.close();
  });

  it('is reachable', async () => {
    const result = await handle.db.execute(sql`select 1 as one`);
    expect(result.rows[0]).toEqual({ one: 1 });
  });

  it('has the baseline migration applied (pgcrypto available)', async () => {
    const result = await handle.db.execute(
      sql`select count(*)::int as n from pg_extension where extname = 'pgcrypto'`,
    );
    expect(result.rows[0]).toEqual({ n: 1 });
  });
});
