import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema.js';

/**
 * Both the pooled client and the `tx` of `db.transaction(async (tx) => …)` are assignable to
 * this type, so services can take "a Database, possibly a transaction".
 */
export type Database = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export interface DbHandle {
  db: Database;
  pool: pg.Pool;
  close(): Promise<void>;
}

/** Creates a pooled Drizzle client (camelCase properties ↔ snake_case columns). */
export function createDb(connectionString: string): DbHandle {
  const pool = new pg.Pool({ connectionString, max: 10 });
  const db = drizzle(pool, { schema, casing: 'snake_case' });
  return { db, pool, close: () => pool.end() };
}
