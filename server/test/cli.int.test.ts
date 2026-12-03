import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { runCli } from '../src/cli.js';
import { users } from '../src/shared/db/tables/users.js';
import { verifyPassword } from '../src/shared/auth/password.js';
import { closeTestDb, resetDb, testDb } from './support/db.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});
const USAGE =
  'usage: cli create-tenant --name <name> | create-user --email <email> --name <name> --password <password> --kind CUSTOMER|PLATFORM [--tenant <id>] [--role admin|member]';

async function run(...argv: string[]) {
  const out: string[] = [];
  const code = await runCli(argv, { db, out: (l) => out.push(l) });
  return { code, out };
}

describe('cli', () => {
  beforeEach(() => resetDb());

  it('create-tenant prints the new tenant id', async () => {
    const { code, out } = await run('create-tenant', '--name', 'FuturaNet Ltda');
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^tenant created: [0-9a-f-]{36}$/);
  });

  it('create-user creates a CUSTOMER admin with a hashed password', async () => {
    const tenantId = (await run('create-tenant', '--name', 'Acme')).out[0]!.split(': ')[1]!;
    const { code, out } = await run(
      'create-user',
      '--email',
      'Ana@Acme.com.br',
      '--name',
      'Ana',
      '--password',
      'senha-forte-123',
      '--kind',
      'CUSTOMER',
      '--tenant',
      tenantId,
      '--role',
      'admin',
    );
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^user created: [0-9a-f-]{36}$/);
    const [u] = await db.select().from(users).where(eq(users.email, 'ana@acme.com.br'));
    expect(u).toMatchObject({ tenantId, kind: 'CUSTOMER', role: 'admin', name: 'Ana' });
    expect(await verifyPassword(u!.passwordHash, 'senha-forte-123')).toBe(true);
  });

  it('PLATFORM users have no tenant and role admin', async () => {
    await run(
      'create-user',
      '--email',
      'ops@futuranet.com.br',
      '--name',
      'Ops',
      '--password',
      'senha-forte-123',
      '--kind',
      'PLATFORM',
    );
    const [u] = await db.select().from(users).where(eq(users.email, 'ops@futuranet.com.br'));
    expect(u).toMatchObject({ tenantId: null, kind: 'PLATFORM', role: 'admin' });
  });

  it.each([
    [
      [
        'create-user',
        '--email',
        'a@b.com',
        '--name',
        'A',
        '--password',
        'senha-forte-123',
        '--kind',
        'CUSTOMER',
      ],
      'error: --tenant is required for CUSTOMER users',
    ],
    [
      [
        'create-user',
        '--email',
        'a@b.com',
        '--name',
        'A',
        '--password',
        'senha-forte-123',
        '--kind',
        'PLATFORM',
        '--tenant',
        '00000000-0000-4000-8000-000000000000',
      ],
      'error: PLATFORM users cannot belong to a tenant',
    ],
    [
      [
        'create-user',
        '--email',
        'a@b.com',
        '--name',
        'A',
        '--password',
        'senha-forte-123',
        '--kind',
        'CUSTOMER',
        '--tenant',
        '00000000-0000-4000-8000-000000000000',
      ],
      'error: tenant not found',
    ],
    [
      [
        'create-user',
        '--email',
        'a@b.com',
        '--name',
        'A',
        '--password',
        'curta',
        '--kind',
        'PLATFORM',
      ],
      'error: password must have at least 10 characters',
    ],
    [['create-tenant'], 'error: --name is required'],
  ])('fails with exit code 1: %j', async (argv, message) => {
    const { code, out } = await run(...argv);
    expect(code).toBe(1);
    expect(out).toEqual([message]);
  });

  it('rejects a duplicate e-mail and unknown commands', async () => {
    const args = [
      'create-user',
      '--email',
      'ops@futuranet.com.br',
      '--name',
      'Ops',
      '--password',
      'senha-forte-123',
      '--kind',
      'PLATFORM',
    ];
    await run(...args);
    expect(await run(...args)).toEqual({ code: 1, out: ['error: email already in use'] });
    expect(await run('drop-everything')).toEqual({ code: 1, out: [USAGE] });
  });
});
