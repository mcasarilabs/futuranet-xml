import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { CompanyService } from '../../../src/shared/companies/company-service.js';
import { companyRegistrySnapshots } from '../../../src/shared/companies/tables.js';
import { EventBus } from '../../../src/shared/events/event-bus.js';
import { AppError } from '../../../src/shared/http/errors.js';
import { FakeClock } from '../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { createCompany, createTenant } from '../../support/factories.js';
import { FakeRegistryProvider, REGISTRY_SAMPLE } from '../../support/registry-fixtures.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});

describe('company registry cache', () => {
  let clock: FakeClock;
  let registry: FakeRegistryProvider;
  let service: CompanyService;
  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock();
    registry = new FakeRegistryProvider();
    service = new CompanyService({ db, clock, eventBus: new EventBus(), registry });
  });

  it('refreshRegistry always fetches, stores a snapshot and updates denormalized columns', async () => {
    const t = await createTenant(db);
    const c = await createCompany(db, t.id, { cnpj: '12345678000195', legalName: 'MANUAL' });
    const v = await service.refreshRegistry(t.id, c.id);
    expect(v).toMatchObject({
      legalName: 'ACME COMERCIO DE ALIMENTOS LTDA',
      tradeName: 'ACME ALIMENTOS',
      mainCnae: '4639701 - Comércio atacadista de produtos alimentícios em geral',
      addressLine: 'RUA DAS FLORES, 100, SALA 2, CENTRO',
      city: 'SAO PAULO',
      uf: 'SP',
      zipCode: '01001000',
      shareCapital: '150000.50',
      registryFetchedAt: '2026-11-27T12:00:00.000Z',
    });
    const snaps = await db
      .select()
      .from(companyRegistrySnapshots)
      .where(eq(companyRegistrySnapshots.companyId, c.id));
    expect(snaps).toHaveLength(1);
    expect(snaps[0]).toMatchObject({
      provider: 'brasilapi',
      payload: { ...REGISTRY_SAMPLE, cnpj: '12345678000195' },
    });
    await service.refreshRegistry(t.id, c.id);
    expect(registry.calls).toHaveLength(2);
  });

  it('lookupRegistry reuses a same-tenant snapshot younger than 24 h', async () => {
    const t = await createTenant(db);
    const c = await createCompany(db, t.id, { cnpj: '12345678000195' });
    await service.refreshRegistry(t.id, c.id);
    clock.advanceMinutes(23 * 60);
    await service.lookupRegistry(t.id, '12.345.678/0001-95');
    expect(registry.calls).toHaveLength(1);
    clock.advanceMinutes(61);
    await service.lookupRegistry(t.id, '12345678000195');
    expect(registry.calls).toHaveLength(2);
  });

  it('never reuses another tenant snapshot', async () => {
    const a = await createTenant(db);
    const b = await createTenant(db);
    const c = await createCompany(db, a.id, { cnpj: '12345678000195' });
    await service.refreshRegistry(a.id, c.id);
    await service.lookupRegistry(b.id, '12345678000195');
    expect(registry.calls).toHaveLength(2);
  });

  it('propagates REGISTRY_UNAVAILABLE and leaves the company untouched', async () => {
    const t = await createTenant(db);
    const c = await createCompany(db, t.id, { legalName: 'MANUAL' });
    registry.error = new AppError('REGISTRY_UNAVAILABLE', 'x', 503);
    await expect(service.refreshRegistry(t.id, c.id)).rejects.toMatchObject({
      code: 'REGISTRY_UNAVAILABLE',
    });
    expect((await service.get(t.id, c.id)).legalName).toBe('MANUAL');
  });
});
