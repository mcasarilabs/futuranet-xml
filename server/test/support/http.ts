import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import type { AppConfig } from '../../src/shared/config/env.js';
import type { Database } from '../../src/shared/db/client.js';
import { users } from '../../src/shared/db/tables/users.js';
import type { EventBus } from '../../src/shared/events/event-bus.js';
import type { ModuleDeps } from '../../src/shared/module.js';
import { hashPassword } from '../../src/shared/auth/password.js';
import type { UserKind, UserRole } from '../../src/shared/auth/session-service.js';
import { closeTestDb, testConfig, testDeps } from './db.js';
import { FakeClock } from './fake-clock.js';

export interface TestApp {
  app: FastifyInstance;
  db: Database;
  clock: FakeClock;
  config: AppConfig;
  eventBus: EventBus;
  deps: ModuleDeps;
  close(): Promise<void>;
}

export async function buildTestApp(opts: { config?: Partial<AppConfig> } = {}): Promise<TestApp> {
  const xmlDir = mkdtempSync(join(tmpdir(), 'gx-xml-'));
  const config = testConfig({ xmlStorageDir: xmlDir, ...opts.config });
  const clock = new FakeClock();
  const deps = testDeps({ config, clock });
  const app = await buildApp(deps);
  return {
    app,
    db: deps.db,
    clock,
    config,
    eventBus: deps.eventBus,
    deps,
    async close() {
      await app.close();
      rmSync(xmlDir, { recursive: true, force: true });
      await closeTestDb();
    },
  };
}

export interface CreatedUser {
  id: string;
  email: string;
  password: string;
  name: string;
  tenantId: string | null;
  kind: UserKind;
  role: UserRole;
}

export async function createUser(
  db: Database,
  o: {
    tenantId: string | null;
    kind?: UserKind;
    role?: UserRole;
    email?: string;
    password?: string;
    name?: string;
  },
): Promise<CreatedUser> {
  const password = o.password ?? 'senha-segura-123';
  const email = (o.email ?? `user-${randomBytes(4).toString('hex')}@example.com`).toLowerCase();
  const kind = o.kind ?? 'CUSTOMER';
  const role = o.role ?? 'member';
  const name = o.name ?? 'Usuário Teste';
  const [row] = await db
    .insert(users)
    .values({
      tenantId: o.tenantId,
      kind,
      email,
      passwordHash: await hashPassword(password),
      name,
      role,
    })
    .returning();
  return { id: row!.id, email, password, name, tenantId: o.tenantId, kind, role };
}
