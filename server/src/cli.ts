import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { eq } from 'drizzle-orm';
import './shared/config/load-env.js';
import { databaseUrl } from './shared/config/database-urls.js';
import { hashPassword } from './shared/auth/password.js';
import { type Database, createDb } from './shared/db/client.js';
import { tenants } from './shared/db/tables/tenants.js';
import { users } from './shared/db/tables/users.js';

const USAGE =
  'usage: cli create-tenant --name <name> | create-user --email <email> --name <name> --password <password> --kind CUSTOMER|PLATFORM [--tenant <id>] [--role admin|member]';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
};

export async function runCli(
  argv: string[],
  io: { db: Database; out: (line: string) => void },
): Promise<number> {
  const { out, db } = io;
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: true,
      options: {
        name: { type: 'string' },
        email: { type: 'string' },
        password: { type: 'string' },
        kind: { type: 'string' },
        tenant: { type: 'string' },
        role: { type: 'string' },
      },
    });
  } catch {
    out(USAGE);
    return 1;
  }
  const { values, positionals } = parsed;
  const fail = (message: string): number => {
    out(`error: ${message}`);
    return 1;
  };

  if (positionals[0] === 'create-tenant') {
    if (!values.name?.trim()) return fail('--name is required');
    const [row] = await db.insert(tenants).values({ name: values.name.trim() }).returning();
    out(`tenant created: ${row!.id}`);
    return 0;
  }

  if (positionals[0] === 'create-user') {
    if (!values.email || !values.name || !values.password) {
      return fail('--email, --name and --password are required');
    }
    if (values.kind !== 'CUSTOMER' && values.kind !== 'PLATFORM') {
      return fail('--kind must be CUSTOMER or PLATFORM');
    }
    if (values.password.length < 10) return fail('password must have at least 10 characters');
    const role = values.kind === 'PLATFORM' ? 'admin' : (values.role ?? 'member');
    if (role !== 'admin' && role !== 'member') return fail('--role must be admin or member');
    let tenantId: string | null = null;
    if (values.kind === 'PLATFORM') {
      if (values.tenant) return fail('PLATFORM users cannot belong to a tenant');
    } else {
      if (!values.tenant) return fail('--tenant is required for CUSTOMER users');
      if (!UUID.test(values.tenant)) return fail('tenant not found');
      const [t] = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.id, values.tenant))
        .limit(1);
      if (!t) return fail('tenant not found');
      tenantId = t.id;
    }
    try {
      const [row] = await db
        .insert(users)
        .values({
          tenantId,
          kind: values.kind,
          email: values.email.trim().toLowerCase(),
          name: values.name,
          role,
          passwordHash: await hashPassword(values.password),
        })
        .returning();
      out(`user created: ${row!.id}`);
      return 0;
    } catch (error) {
      if (isUniqueViolation(error)) return fail('email already in use');
      throw error;
    }
  }

  out(USAGE);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const handle = createDb(databaseUrl());
  try {
    process.exitCode = await runCli(process.argv.slice(2), {
      db: handle.db,
      out: (line) => process.stdout.write(`${line}\n`),
    });
  } finally {
    await handle.close();
  }
}
