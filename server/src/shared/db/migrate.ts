import '../config/load-env.js';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { databaseUrl, testDatabaseUrl } from '../config/database-urls.js';
import { createDb } from './client.js';

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../drizzle', import.meta.url));

/** Applies all pending SQL migrations in server/drizzle to the given database. */
export async function runMigrations(connectionString: string): Promise<void> {
  const handle = createDb(connectionString);
  try {
    await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await handle.close();
  }
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const url = process.argv.includes('--test') ? testDatabaseUrl() : databaseUrl();
  runMigrations(url)
    .then(() => {
      process.stdout.write('migrations applied\n');
    })
    .catch((error: unknown) => {
      process.stderr.write(`migration failed: ${String(error)}\n`);
      process.exit(1);
    });
}
