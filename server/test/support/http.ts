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
import { createTenant } from './factories.js';
import { createXmlManagerModule } from '../../src/modules/xml-manager/index.js';
import { FsXmlStorage, type XmlStorage } from '../../src/modules/xml-manager/infra/xml-storage.js';
import { FakeSefazTransport } from './fake-sefaz-transport.js';
import { FakeRegistryProvider } from './registry-fixtures.js';

export interface TestApp {
  app: FastifyInstance;
  db: Database;
  clock: FakeClock;
  config: AppConfig;
  eventBus: EventBus;
  deps: ModuleDeps;
  routes: string[];
  registry: FakeRegistryProvider;
  transport: FakeSefazTransport;
  storage: XmlStorage;
  close(): Promise<void>;
}

export async function buildTestApp(
  opts: { config?: Partial<AppConfig>; importMaxBytes?: number; webDistDir?: string } = {},
): Promise<TestApp> {
  const xmlDir = mkdtempSync(join(tmpdir(), 'gx-xml-'));
  const config = testConfig({ xmlStorageDir: xmlDir, ...opts.config });
  const clock = new FakeClock();
  const deps = testDeps({ config, clock });
  const routes: string[] = [];
  const registry = new FakeRegistryProvider();
  const transport = new FakeSefazTransport();
  const storage = new FsXmlStorage(xmlDir);
  const app = await buildApp(deps, {
    registryProvider: registry,
    webDistDir: opts.webDistDir,
    modules: [createXmlManagerModule({ transport, storage, importMaxBytes: opts.importMaxBytes })],
    onRoute: (r) => routes.push(`${r.method} ${r.url}`),
  });
  return {
    app,
    db: deps.db,
    clock,
    config,
    eventBus: deps.eventBus,
    deps,
    routes,
    registry,
    transport,
    storage,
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

/** Logs in through the real route and returns "gx_session=<token>". */
export async function loginAs(
  app: FastifyInstance,
  u: { email: string; password: string },
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: u.email, password: u.password },
  });
  if (res.statusCode !== 200) throw new Error(`loginAs failed: ${res.statusCode} ${res.body}`);
  return String([res.headers['set-cookie']].flat()[0]).split(';')[0]!;
}

export async function signIn(
  t: TestApp,
  o: { role?: UserRole; tenantId?: string; kind?: UserKind } = {},
): Promise<{ tenantId: string | null; user: CreatedUser; cookie: string }> {
  const kind = o.kind ?? 'CUSTOMER';
  const tenantId = kind === 'PLATFORM' ? null : (o.tenantId ?? (await createTenant(t.db)).id);
  const role = kind === 'PLATFORM' ? 'admin' : (o.role ?? 'member');
  const user = await createUser(t.db, { tenantId, kind, role });
  return { tenantId, user, cookie: await loginAs(t.app, user) };
}

export function multipartPayload(
  fields: Record<string, string>,
  files: { field: string; filename: string; content: Buffer }[],
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----gx${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const f of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${f.field}"; filename="${f.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
      ),
    );
    parts.push(f.content, Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
