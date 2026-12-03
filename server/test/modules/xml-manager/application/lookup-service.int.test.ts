import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  xmDocuments,
  xmSefazRequests,
  xmSyncState,
} from '../../../../src/modules/xml-manager/infra/tables.js';
import { buildXmlManagerApiServices } from '../../../../src/modules/xml-manager/application/container.js';
import type { LookupService } from '../../../../src/modules/xml-manager/application/lookup-service.js';
import { buildTestApp, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import {
  createCompany,
  createDocument,
  createLoggedRequest,
  createSyncState,
  createTenant,
} from '../../../support/factories.js';
import { FIXTURE_CH_NFE, distSoapBody, sefazResponseFixture } from '../../../support/fixtures.js';

const KEY = FIXTURE_CH_NFE; // the procNFe inside ret-cons-nsu-138.xml
const BAD_KEY = KEY.slice(0, 43) + String((Number(KEY[43]) + 1) % 10); // wrong check digit

describe('LookupService.lookupByAccessKey', () => {
  let t: TestApp;
  let lookup: LookupService;
  let tenantId: string;
  let company: { id: string; tenantId: string };
  let companyId: string;
  beforeAll(async () => {
    t = await buildTestApp();
    lookup = buildXmlManagerApiServices(t.deps, {
      transport: t.transport,
      storage: t.storage,
    }).lookup;
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDb();
    t.transport.requests.length = 0;
    tenantId = (await createTenant(t.db)).id;
    company = await createCompany(t.db, tenantId);
    companyId = company.id;
  });

  it('138 → FOUND, document stored with source CONS_CH_NFE, request logged as MANUAL', async () => {
    await createSyncState(t.db, company);
    t.transport.enqueue(sefazResponseFixture('ret-cons-nsu-138.xml'));
    const r = await lookup.lookupByAccessKey(tenantId, companyId, KEY);
    expect(r.kind).toBe('FOUND');
    const [doc] = await t.db
      .select()
      .from(xmDocuments)
      .where(eq(xmDocuments.id, (r as { documentId: string }).documentId));
    expect(doc!.source).toBe('CONS_CH_NFE');
    expect(t.transport.requests[0]!.body).toContain(`<consChNFe><chNFe>${KEY}</chNFe></consChNFe>`);
    const [req] = await t.db
      .select()
      .from(xmSefazRequests)
      .where(eq(xmSefazRequests.companyId, companyId));
    expect(req).toMatchObject({
      queryType: 'CONS_CH_NFE',
      origin: 'MANUAL',
      status: 'COMPLETED',
      cStat: '138',
      chNfe: KEY,
    });
  });

  it.each([
    ['137', () => sefazResponseFixture('ret-cons-nsu-137.xml')],
    [
      '632',
      () =>
        distSoapBody({
          cStat: '632',
          xMotivo:
            'Rejeicao: Solicitacao fora de prazo, a NF-e nao esta mais disponivel para download',
        }),
    ],
  ])('cStat %s → NOT_FOUND', async (cStat, response) => {
    await createSyncState(t.db, company);
    t.transport.enqueue(response());
    expect(await lookup.lookupByAccessKey(tenantId, companyId, KEY)).toMatchObject({
      kind: 'NOT_FOUND',
      cStat,
    });
  });

  it('invalid check digit → 400 and no SEFAZ call', async () => {
    await createSyncState(t.db, company);
    await expect(lookup.lookupByAccessKey(tenantId, companyId, BAD_KEY)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      message: 'Chave de acesso inválida. Informe os 44 dígitos da NF-e.',
    });
    expect(t.transport.requests).toHaveLength(0);
  });

  it('18 point queries in the last hour → 429 QUOTA_EXCEEDED, no SEFAZ call', async () => {
    await createSyncState(t.db, company);
    for (let i = 0; i < 18; i++) {
      await createLoggedRequest(
        t.db,
        { tenantId, companyId },
        {
          queryType: i % 2 ? 'CONS_NSU' : 'CONS_CH_NFE',
          startedAt: new Date('2026-11-27T11:30:00Z'),
        },
      );
    }
    await expect(lookup.lookupByAccessKey(tenantId, companyId, KEY)).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      status: 429,
      message:
        'Limite de 18 consultas por hora atingido (18/18). Tente novamente a partir de 27/11/2026 09:30.',
      details: { used: 18, limit: 18, retryAt: '2026-11-27T12:30:00.000Z' },
    });
    expect(t.transport.requests).toHaveLength(0);
  });

  it('locked / backoff / paused companies are refused before dispatch', async () => {
    await createSyncState(t.db, company, {
      status: 'LOCKED_656',
      lockedUntil: new Date('2026-11-27T12:40:00Z'),
    });
    await expect(lookup.lookupByAccessKey(tenantId, companyId, KEY)).rejects.toMatchObject({
      code: 'COMPANY_LOCKED',
      status: 409,
      message: 'CNPJ bloqueado pela SEFAZ (consumo indevido) até 27/11/2026 09:40.',
      details: { until: '2026-11-27T12:40:00.000Z' },
    });
    await t.db
      .update(xmSyncState)
      .set({ status: 'BACKOFF', lockedUntil: null, backoffUntil: new Date('2026-11-27T12:40:00Z') })
      .where(eq(xmSyncState.companyId, companyId));
    await expect(lookup.lookupByAccessKey(tenantId, companyId, KEY)).rejects.toMatchObject({
      code: 'COMPANY_LOCKED',
      message: 'SEFAZ indisponível para este CNPJ. Nova tentativa a partir de 27/11/2026 09:40.',
    });
    await t.db
      .update(xmSyncState)
      .set({ status: 'PAUSED_AUTH', backoffUntil: null })
      .where(eq(xmSyncState.companyId, companyId));
    await expect(lookup.lookupByAccessKey(tenantId, companyId, KEY)).rejects.toMatchObject({
      code: 'COMPANY_PAUSED',
      status: 409,
      message: 'Sincronização pausada para este CNPJ. Verifique o painel.',
    });
    expect(t.transport.requests).toHaveLength(0);
  });

  it('656 locks the company for 65 minutes and answers COMPANY_LOCKED', async () => {
    await createSyncState(t.db, company);
    t.transport.enqueue(sefazResponseFixture('ret-dist-656.xml'));
    await expect(lookup.lookupByAccessKey(tenantId, companyId, KEY)).rejects.toMatchObject({
      code: 'COMPANY_LOCKED',
      details: { until: '2026-11-27T13:05:00.000Z' },
    });
    const [s] = await t.db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
    expect(s!.status).toBe('LOCKED_656');
  });

  it('transport error → NOT_FOUND TRANSPORT_ERROR and company in BACKOFF', async () => {
    await createSyncState(t.db, company);
    t.transport.enqueueError('socket hang up');
    expect(await lookup.lookupByAccessKey(tenantId, companyId, KEY)).toEqual({
      kind: 'NOT_FOUND',
      cStat: 'TRANSPORT_ERROR',
      xMotivo: 'Não foi possível comunicar com a SEFAZ. Tente novamente em alguns minutos.',
    });
    const [s] = await t.db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
    expect(s!.status).toBe('BACKOFF');
  });

  it('an existing PROC_NFE is returned without calling SEFAZ', async () => {
    await createSyncState(t.db, company);
    const id = await createDocument(
      t.db,
      { tenantId, companyId },
      { docType: 'PROC_NFE', schema: 'procNFe_v4.00.xsd', chNfe: KEY },
    );
    expect(await lookup.lookupByAccessKey(tenantId, companyId, KEY)).toEqual({
      kind: 'FOUND',
      documentId: id,
    });
    expect(t.transport.requests).toHaveLength(0);
  });

  it('another tenant → 404', async () => {
    await createSyncState(t.db, company);
    const other = (await createTenant(t.db)).id;
    await expect(lookup.lookupByAccessKey(other, companyId, KEY)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
