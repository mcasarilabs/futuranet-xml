const DEFAULT_DATABASE_URL = 'postgres://postgres:postgres@localhost:54329/gestorxml';
const DEFAULT_TEST_DATABASE_URL = 'postgres://postgres:postgres@localhost:54329/gestorxml_test';

/** Database connection strings, from env with local-development defaults. */
export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
}

export function testDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
}
