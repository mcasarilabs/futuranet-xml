import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CompanyService,
  type CompanyInput,
} from '../../../src/shared/companies/company-service.js';
import { EventBus, type CompanyChangedEvent } from '../../../src/shared/events/event-bus.js';
import { FakeClock } from '../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { createCertificate, createTenant } from '../../support/factories.js';
import { FakeRegistryProvider } from '../../support/registry-fixtures.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});

describe('CompanyService.create', () => {
  let service: CompanyService;
  let events: CompanyChangedEvent[];
  let tenantId: string;
  let input: CompanyInput;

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
    tenantId = (await createTenant(db)).id;
    const cert = await createCertificate(db, tenantId, { cnpjBase: '12345678' });
    input = {
      cnpj: '12.345.678/0001-95',
      legalName: 'ACME LTDA',
      uf: 'SP',
      environment: 1,
      certificateId: cert.id,
    };
  });

  it('creates a head-office company with normalized CNPJ and publishes company.changed', async () => {
    const view = await service.create(tenantId, input);
    expect(view).toMatchObject({
      cnpj: '12345678000195',
      legalName: 'ACME LTDA',
      uf: 'SP',
      environment: 1,
      initialUltNsu: 0,
      active: true,
      isHeadOffice: true,
      registryFetchedAt: null,
    });
    expect(events).toEqual([{ type: 'company.changed', tenantId, companyId: view.id }]);
  });

  it('rejects an invalid CNPJ check digit, invalid UF and negative initial NSU with 400', async () => {
    await expect(
      service.create(tenantId, { ...input, cnpj: '12345678000100' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      message: 'CNPJ inválido. Verifique os 14 dígitos.',
    });
    await expect(service.create(tenantId, { ...input, uf: 'XX' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'UF inválida.',
    });
    await expect(service.create(tenantId, { ...input, initialUltNsu: -1 })).rejects.toMatchObject({
      message: 'O NSU inicial deve ser um número inteiro maior ou igual a zero.',
    });
  });

  it('rejects a certificate whose CNPJ base differs (prevents SEFAZ 593)', async () => {
    const other = await createCertificate(db, tenantId, { cnpjBase: '98765432' });
    await expect(
      service.create(tenantId, { ...input, certificateId: other.id }),
    ).rejects.toMatchObject({
      code: 'CERTIFICATE_MISMATCH',
      status: 422,
      message:
        'O certificado selecionado não pertence à raiz deste CNPJ. Selecione o certificado da empresa.',
    });
  });

  it('rejects PF certificates and certificates of another tenant', async () => {
    const pf = await createCertificate(db, tenantId, {
      holderType: 'PF',
      cnpjBase: null,
      cpf: '12345678909',
    });
    await expect(
      service.create(tenantId, { ...input, certificateId: pf.id }),
    ).rejects.toMatchObject({
      code: 'CERTIFICATE_MISMATCH',
      message: 'Certificados de pessoa física (CPF) ainda não podem ser vinculados a empresas.',
    });
    const otherTenant = await createTenant(db);
    const foreign = await createCertificate(db, otherTenant.id, { cnpjBase: '12345678' });
    await expect(
      service.create(tenantId, { ...input, certificateId: foreign.id }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
      message: 'Certificado não encontrado.',
    });
  });

  it('CNPJ+environment is unique across all tenants (409); another environment is allowed', async () => {
    await service.create(tenantId, input);
    const t2 = (await createTenant(db)).id;
    const cert2 = await createCertificate(db, t2, { cnpjBase: '12345678' });
    await expect(service.create(t2, { ...input, certificateId: cert2.id })).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
      message: 'Este CNPJ já está cadastrado neste ambiente.',
    });
    await expect(
      service.create(t2, { ...input, certificateId: cert2.id, environment: 2 }),
    ).resolves.toMatchObject({ environment: 2 });
  });
});
