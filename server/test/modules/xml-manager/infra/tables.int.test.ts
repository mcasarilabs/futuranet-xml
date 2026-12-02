import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { closeTestDb, testDb } from '../../../support/db.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});

describe('database schema', () => {
  it('has every C3 table', async () => {
    const r = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    );
    expect(r.rows.map((x) => x.table_name)).toEqual([
      'certificates',
      'companies',
      'company_registry_snapshots',
      'notifications',
      'sessions',
      'tenant_settings',
      'tenants',
      'users',
      'xm_documents',
      'xm_manifestations',
      'xm_recovery_queue',
      'xm_sefaz_requests',
      'xm_sync_state',
    ]);
  });

  it('makes (company_id, nsu) unique only where nsu is not null', async () => {
    const r = await db.execute(
      sql`select indexdef from pg_indexes where indexname = 'xm_documents_company_nsu_uq'`,
    );
    expect(String(r.rows[0]!.indexdef)).toMatch(
      /UNIQUE INDEX .* \(company_id, nsu\) WHERE \(nsu IS NOT NULL\)/,
    );
  });

  it('keys xm_sync_state by company_id', async () => {
    const r = await db.execute(sql`
      select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = 'xm_sync_state'::regclass and i.indisprimary`);
    expect(r.rows).toEqual([{ attname: 'company_id' }]);
  });

  it('uses the design column names', async () => {
    const r = await db.execute(
      sql`select column_name from information_schema.columns where table_name = 'xm_sync_state' order by column_name`,
    );
    expect(r.rows.map((x) => x.column_name)).toEqual(
      expect.arrayContaining([
        'last_cstat',
        'last_xmotivo',
        'lease_owner',
        'lease_until',
        'resume_status',
        'recovery_target_nsu',
        'dist_not_before',
      ]),
    );
  });
});
