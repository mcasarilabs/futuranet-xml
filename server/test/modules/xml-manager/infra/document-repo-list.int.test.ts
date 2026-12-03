import { beforeAll, describe, expect, it } from 'vitest';
import { DocumentRepo } from '../../../../src/modules/xml-manager/infra/document-repo.js';
import { resetDb, testDb } from '../../../support/db.js';
import {
  createCompany,
  createDocument,
  createManifestation,
  createTenant,
} from '../../../support/factories.js';

const db = testDb();
const KEY1 = '35261198765432000198550010004829101123456780';
const KEY2 = '35261198765432000198550010000007771876543213';
const KEY3 = '35261011122233000183550010000000011000000011';
const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);

describe('document queries', () => {
  let tenantId: string;
  let companyId: string;
  let d: Record<string, string> = {};
  let tenantB: string;
  const repo = new DocumentRepo(db);
  const list = (f: object = {}, page = 1, pageSize = 25) =>
    repo.search(tenantId, f, page, pageSize);

  beforeAll(async () => {
    await resetDb();
    tenantId = (await createTenant(db)).id;
    companyId = (await createCompany(db, tenantId, { cnpj: '12345678000195' })).id;
    const ctx = { tenantId, companyId };
    const emit = { cnpjEmit: '98765432000198', emitName: 'FORNECEDOR EXEMPLO S.A.' };
    const d1 = await createDocument(db, ctx, {
      docType: 'PROC_NFE',
      schema: 'procNFe_v4.00.xsd',
      chNfe: KEY1,
      nsu: 10,
      ...emit,
      dhEmi: new Date('2026-11-20T13:15:00Z'),
      vNf: '1234.56',
      nNf: '482910',
      serie: '1',
    });
    const d2 = await createDocument(db, ctx, {
      docType: 'RES_NFE',
      chNfe: KEY1,
      nsu: 9,
      ...emit,
      dhEmi: new Date('2026-11-20T13:15:00Z'),
      cSitNfe: 1,
      supersededBy: d1,
    });
    const d3 = await createDocument(db, ctx, {
      docType: 'RES_NFE',
      chNfe: KEY2,
      nsu: 11,
      ...emit,
      dhEmi: new Date('2026-11-21T12:00:00Z'),
      vNf: '500.00',
      cSitNfe: 1,
    });
    const d4 = await createDocument(db, ctx, {
      docType: 'RES_NFE',
      chNfe: KEY3,
      nsu: 12,
      cnpjEmit: '11122233000183',
      emitName: 'OUTRO EMITENTE LTDA',
      dhEmi: new Date('2026-10-05T12:00:00Z'),
      cSitNfe: 3,
    });
    const d5 = await createDocument(db, ctx, {
      docType: 'PROC_EVENTO',
      schema: 'procEventoNFe_v1.00.xsd',
      chNfe: KEY1,
      nsu: 13,
      tpEvento: '110111',
      nSeqEvento: 1,
      xEvento: 'Cancelamento',
    });
    await createManifestation(db, ctx, { chNfe: KEY2, status: 'PENDING' });
    tenantB = (await createTenant(db)).id;
    const cb = await createCompany(db, tenantB, { cnpj: '98765432000198' });
    const d6 = await createDocument(db, { tenantId: tenantB, companyId: cb.id }, { chNfe: KEY2 });
    d = { d1, d2, d3, d4, d5, d6 };
  });

  it('defaults: hides superseded rows, orders by dhEmi desc nulls last', async () => {
    const r = await list();
    expect(r.total).toBe(4);
    expect(ids(r)).toEqual([d.d3, d.d1, d.d4, d.d5]);
    expect(r.items[1]).toEqual({
      id: d.d1,
      companyId,
      companyCnpj: '12345678000195',
      docType: 'PROC_NFE',
      chNFe: KEY1,
      nsu: 10,
      nNF: '482910',
      serie: '1',
      emitCnpj: '98765432000198',
      emitName: 'FORNECEDOR EXEMPLO S.A.',
      dhEmi: '2026-11-20T13:15:00.000Z',
      vNf: '1234.56',
      cSitNfe: null,
      tpEvento: null,
      xEvento: null,
      source: 'DIST_NSU',
      cienciaStatus: null,
      createdAt: expect.any(String),
    });
  });

  it.each([
    [{ includeSuperseded: true }, ['d3', 'd2', 'd1', 'd4', 'd5']],
    [{ docTypes: ['RES_EVENTO', 'PROC_EVENTO'] }, ['d5']],
    [{ cSitNfe: 3 }, ['d4']],
    [{ emitter: '98765432' }, ['d3', 'd1']],
    [{ emitter: 'outro' }, ['d4']],
    [{ chNFe: KEY1 }, ['d1', 'd5']],
    [
      { from: new Date('2026-11-01T03:00:00Z'), to: new Date('2026-12-01T03:00:00Z') },
      ['d3', 'd1'],
    ],
    [{ cienciaStatus: 'PENDING' }, ['d3']],
    [{ cienciaStatus: 'NONE' }, ['d1', 'd4', 'd5']],
  ])('filter %j', async (filter, expected) => {
    expect(ids(await list(filter))).toEqual(expected.map((k) => d[k]));
  });

  it('pages, exposes ciência status and never returns other tenants', async () => {
    expect(ids(await list({}, 2, 2))).toEqual([d.d4, d.d5]);
    expect((await list({ chNFe: KEY2 })).items[0]!.cienciaStatus).toBe('PENDING');
    expect(ids(await repo.search(tenantB, {}, 1, 25))).toEqual([d.d6]);
  });

  it('detail includes related documents of the same access key; other tenant → null', async () => {
    const detail = await repo.getDetail(tenantId, d.d1!);
    expect(detail).toMatchObject({ id: d.d1, schema: 'procNFe_v4.00.xsd', supersededBy: null });
    expect(detail!.related.map((r) => r.id)).toEqual([d.d2, d.d5]);
    expect(await repo.getDetail(tenantB, d.d1!)).toBeNull();
  });
});
