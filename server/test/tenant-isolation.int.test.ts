import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationService } from '../src/shared/notifications/notification-service.js';
import { buildTestApp, multipartPayload, signIn, type TestApp } from './support/http.js';
import { resetDb } from './support/db.js';
import { FIXTURE_CH_NFE, sefazResponseFixture } from './support/fixtures.js';
import {
  createCertificate,
  createCompany,
  createStoredDocument,
  createSyncState,
} from './support/factories.js';

/** Resources owned by tenant A. Later tasks add fields here and create them in beforeAll. */
interface Seed {
  companyId: string;
  userId: string;
  notificationId: string;
  spareCertificateId: string;
  documentId: string;
}

interface IsolationCase {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  route: string; // registered Fastify pattern (used by the coverage guard)
  url: (s: Seed) => string;
  payload?: (s: Seed) => Record<string, unknown>;
  minRole: 'member' | 'admin';
  multipart?: (s: Seed) => {
    fields: Record<string, string>;
    files: { field: string; filename: string; content: Buffer }[];
  };
}

const CASES: IsolationCase[] = [
  {
    method: 'PATCH',
    route: '/api/users/:id',
    url: (s) => `/api/users/${s.userId}`,
    payload: () => ({ name: 'Invasor' }),
    minRole: 'admin',
  },
  {
    method: 'GET',
    route: '/api/companies/:id',
    url: (s) => `/api/companies/${s.companyId}`,
    minRole: 'member',
  },
  {
    method: 'PATCH',
    route: '/api/companies/:id',
    url: (s) => `/api/companies/${s.companyId}`,
    payload: () => ({ tradeName: 'Invasor' }),
    minRole: 'admin',
  },
  {
    method: 'POST',
    route: '/api/companies/:id/refresh-registry',
    url: (s) => `/api/companies/${s.companyId}/refresh-registry`,
    minRole: 'admin',
  },
  {
    method: 'DELETE',
    route: '/api/certificates/:id',
    url: (s) => `/api/certificates/${s.spareCertificateId}`,
    minRole: 'admin',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/companies/:id/sync-state',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/sync-state`,
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/companies/:id/actions/resume',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/actions/resume`,
    minRole: 'admin',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/companies/:id/actions/resync',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/actions/resync`,
    payload: () => ({ ultNsu: 1 }),
    minRole: 'admin',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/companies/:id/actions/accept-large-gap',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/actions/accept-large-gap`,
    minRole: 'admin',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/companies/:id/recovery-queue',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/recovery-queue`,
    minRole: 'member',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/sefaz-requests',
    url: (s) => `/api/xml-manager/sefaz-requests?companyId=${s.companyId}`,
    minRole: 'member',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/documents',
    url: (s) => `/api/xml-manager/documents?companyId=${s.companyId}`,
    minRole: 'member',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/documents/:id',
    url: (s) => `/api/xml-manager/documents/${s.documentId}`,
    minRole: 'member',
  },
  {
    method: 'GET',
    route: '/api/xml-manager/documents/:id/xml',
    url: (s) => `/api/xml-manager/documents/${s.documentId}/xml`,
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/documents/export',
    url: () => '/api/xml-manager/documents/export',
    payload: (s) => ({ ids: [s.documentId] }),
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/documents/:id/ciencia',
    url: (s) => `/api/xml-manager/documents/${s.documentId}/ciencia`,
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/imports',
    url: () => '/api/xml-manager/imports',
    minRole: 'member',
    multipart: (s) => ({
      fields: { companyId: s.companyId },
      files: [
        {
          field: 'file',
          filename: 'nota.xml',
          content: Buffer.from(
            '<resNFe versao="1.01"><chNFe>35261198765432000198550010004829101123456780</chNFe><cSitNFe>1</cSitNFe></resNFe>',
          ),
        },
      ],
    }),
  },
  {
    method: 'GET',
    route: '/api/xml-manager/dashboard',
    url: (s) => `/api/xml-manager/dashboard?companyId=${s.companyId}`,
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/xml-manager/companies/:id/lookups/access-key',
    url: (s) => `/api/xml-manager/companies/${s.companyId}/lookups/access-key`,
    payload: () => ({ chNFe: FIXTURE_CH_NFE }),
    minRole: 'member',
  },
  {
    method: 'POST',
    route: '/api/notifications/:id/read',
    url: (s) => `/api/notifications/${s.notificationId}/read`,
    minRole: 'member',
  },
];

let t: TestApp;
let seed: Seed;
const cookies: Record<'adminA' | 'memberA' | 'adminB' | 'platform', string> = {
  adminA: '',
  memberA: '',
  adminB: '',
  platform: '',
};

beforeAll(async () => {
  await resetDb();
  t = await buildTestApp();
  const adminA = await signIn(t, { role: 'admin' });
  const memberA = await signIn(t, { role: 'member', tenantId: adminA.tenantId! });
  const adminB = await signIn(t, { role: 'admin' });
  const platform = await signIn(t, { kind: 'PLATFORM' });
  t.transport.enqueue(sefazResponseFixture('ret-cons-nsu-137.xml'));
  const company = await createCompany(t.db, adminA.tenantId!);
  await createSyncState(t.db, company);
  const notificationId = await new NotificationService(t.db, t.clock).create(adminA.tenantId!, {
    kind: 'SEFAZ_UNAVAILABLE',
    companyId: company.id,
    messagePt: 'Aviso de teste',
  });
  const spareCertificateId = (
    await createCertificate(t.db, adminA.tenantId!, { cnpjBase: '98765432' })
  ).id;
  const documentId = (
    await createStoredDocument(
      t.db,
      { tenantId: adminA.tenantId!, companyId: company.id },
      {
        docType: 'RES_NFE',
        chNfe: '35261198765432000198550010000007771876543213',
        cSitNfe: 1,
      },
      t.storage,
      '<resNFe/>',
    )
  ).id;
  seed = {
    companyId: company.id,
    userId: memberA.user.id,
    notificationId,
    spareCertificateId,
    documentId,
  };
  Object.assign(cookies, {
    adminA: adminA.cookie,
    memberA: memberA.cookie,
    adminB: adminB.cookie,
    platform: platform.cookie,
  });
});
afterAll(() => t.close());

const send = (c: IsolationCase, cookie?: string) => {
  const mp = c.multipart?.(seed);
  const encoded = mp ? multipartPayload(mp.fields, mp.files) : undefined;
  return t.app.inject({
    method: c.method,
    url: c.url(seed),
    payload: encoded ? encoded.payload : c.payload?.(seed),
    headers: { ...(encoded?.headers ?? {}), ...(cookie ? { cookie } : {}) },
  });
};

describe.each(CASES)('$method $route', (c) => {
  it('anonymous → 401', async () => {
    const r = await send(c);
    expect(r.statusCode).toBe(401);
    expect(r.json().error.code).toBe('UNAUTHENTICATED');
  });
  it('tenant B admin → 404 NOT_FOUND with no data', async () => {
    const r = await send(c, cookies.adminB);
    expect(r.statusCode).toBe(404);
    expect(Object.keys(r.json())).toEqual(['error']);
    expect(r.json().error.code).toBe('NOT_FOUND');
  });
  it('PLATFORM user → 403', async () => {
    expect((await send(c, cookies.platform)).statusCode).toBe(403);
  });
  it.runIf(c.minRole === 'admin')('tenant A member → 403', async () => {
    expect((await send(c, cookies.memberA)).statusCode).toBe(403);
  });
  it('tenant A admin → authorized (not 401/403/404)', async () => {
    expect([401, 403, 404]).not.toContain((await send(c, cookies.adminA)).statusCode);
  });
});

describe('isolation coverage guard', () => {
  it('covers every registered route that has an :id parameter', () => {
    const covered = new Set(CASES.map((c) => `${c.method} ${c.route}`));
    const idRoutes = t.routes.filter((r) => r.includes(':id') && !r.startsWith('HEAD '));
    expect(idRoutes.length).toBeGreaterThan(0);
    expect(idRoutes.filter((r) => !covered.has(r))).toEqual([]);
  });
});
