import '../src/shared/config/load-env.js';
import { testDatabaseUrl } from '../src/shared/config/database-urls.js';
import { runMigrations } from '../src/shared/db/migrate.js';

/** Runs once before all test files: brings the test database to the latest migration. */
export default async function setup(): Promise<void> {
  await runMigrations(testDatabaseUrl());
}
