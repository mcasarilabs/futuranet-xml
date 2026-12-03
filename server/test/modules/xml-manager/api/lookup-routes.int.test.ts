import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createLoggedRequest, createSyncState } from '../../../support/factories.js';
import { FIXTURE_CH_NFE, distSoapBody, sefazResponseFixture } from '../../../support/fixtures.js';

const KEY = FIXTURE_CH_NFE;

describe('POST lookups/access-key', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  async function setup() {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    await createSyncState(t.db, c);
    const call = (cookie = m.cookie, chNFe = KEY) =>
      t.app.inject({
        method: 'POST',
        url: `/api/xml-manager/companies/${c.id}/lookups/access-key`,
        headers: { cookie },
        payload: { chNFe },
      });
    return { m, c, call };
  }

  it('member finds a document', async () => {
    const { call } = await setup();
    t.transport.enqueue(sefazResponseFixture('ret-cons-nsu-138.xml'));
    const res = await call();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'FOUND', documentId: expect.any(String) });
  });

  it('137 → NOT_FOUND with pt-BR message; 632 → SEFAZ reason', async () => {
    const { call } = await setup();
    t.transport.enqueue(sefazResponseFixture('ret-cons-nsu-137.xml'));
    expect((await call()).json()).toEqual({
      status: 'NOT_FOUND',
      cStat: '137',
      message: 'Nenhuma NF-e encontrada na SEFAZ para esta chave de acesso.',
    });
    t.transport.enqueue(
      distSoapBody({
        cStat: '632',
        xMotivo:
          'Rejeicao: Solicitacao fora de prazo, a NF-e nao esta mais disponivel para download',
      }),
    );
    expect((await call()).json()).toEqual({
      status: 'NOT_FOUND',
      cStat: '632',
      message:
        'A SEFAZ não retornou o documento: Rejeicao: Solicitacao fora de prazo, a NF-e nao esta mais disponivel para download (código 632).',
    });
  });

  it('quota exhausted → 429 with details', async () => {
    const { m, c, call } = await setup();
    for (let i = 0; i < 18; i++) {
      await createLoggedRequest(
        t.db,
        { tenantId: m.tenantId!, companyId: c.id },
        { queryType: 'CONS_NSU', startedAt: new Date('2026-11-27T11:30:00Z') },
      );
    }
    const res = await call();
    expect(res.statusCode).toBe(429);
    expect(res.json().error).toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { used: 18, limit: 18, retryAt: '2026-11-27T12:30:00.000Z' },
    });
  });

  it('invalid key → 400; other tenant → 404', async () => {
    const { call } = await setup();
    expect((await call(undefined, '123')).statusCode).toBe(400);
    const b = await signIn(t, { role: 'member' });
    expect((await call(b.cookie)).statusCode).toBe(404);
  });
});
