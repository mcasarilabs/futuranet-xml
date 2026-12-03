import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { CompanyService } from '../../../src/shared/companies/company-service.js';
import { EventBus, type CompanyChangedEvent } from '../../../src/shared/events/event-bus.js';
import { FakeClock } from '../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { createCertificate, createCompany, createTenant } from '../../support/factories.js';
import { FakeRegistryProvider } from '../../support/registry-fixtures.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});

describe('CompanyService list/get/update', () => {
  let service: CompanyService;
  let events: CompanyChangedEvent[];
  beforeEach(async () => {
    await resetDb();
    const bus = new EventBus();
    events = [];
    bus.subscribe('company.changed', async (e) => {
      events.push(e);
    });
    service = new CompanyService({
      db,
      clock: new FakeClock(),
      eventBus: bus,
      registry: new FakeRegistryProvider(),
    });
  });

  it('lists only the tenant companies, head office first', async () => {
    const a = await createTenant(db);
    const b = await createTenant(db);
    await createCompany(db, a.id, { cnpj: '12345678000276', legalName: 'ACME FILIAL' });
    await createCompany(db, a.id, { cnpj: '12345678000195', legalName: 'ACME MATRIZ' });
    await createCompany(db, b.id, { cnpj: '98765432000198', legalName: 'OUTRO' });
    expect((await service.list(a.id)).map((c) => c.legalName)).toEqual([
      'ACME MATRIZ',
      'ACME FILIAL',
    ]);
  });

  it('get/update of another tenant company → 404', async () => {
    const a = await createTenant(db);
    const b = await createTenant(db);
    const c = await createCompany(db, a.id);
    await expect(service.get(b.id, c.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
      message: 'Empresa não encontrada.',
    });
    await expect(service.update(b.id, c.id, { legalName: 'X' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('updates fields, deactivates and publishes company.changed', async () => {
    const a = await createTenant(db);
    const c = await createCompany(db, a.id);
    const v = await service.update(a.id, c.id, {
      legalName: 'NOVO NOME',
      initialUltNsu: 500,
      active: false,
    });
    expect(v).toMatchObject({ legalName: 'NOVO NOME', initialUltNsu: 500, active: false });
    expect(events).toEqual([{ type: 'company.changed', tenantId: a.id, companyId: c.id }]);
  });

  it('re-validates a new certificate', async () => {
    const a = await createTenant(db);
    const c = await createCompany(db, a.id, { cnpj: '12345678000195' });
    const wrong = await createCertificate(db, a.id, { cnpjBase: '98765432' });
    await expect(service.update(a.id, c.id, { certificateId: wrong.id })).rejects.toMatchObject({
      code: 'CERTIFICATE_MISMATCH',
    });
  });
});
