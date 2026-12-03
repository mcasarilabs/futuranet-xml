import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../../src/shared/http/errors.js';
import { buildTestApp, signIn, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';
import { createCertificate, createCompany } from '../../support/factories.js';
import { REGISTRY_SAMPLE } from '../../support/registry-fixtures.js';

describe('companies routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDb();
    t.registry.error = null;
    t.registry.calls = [];
  });

  it('admin creates a company; member gets 403', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const member = await signIn(t, { role: 'member', tenantId: admin.tenantId! });
    const cert = await createCertificate(t.db, admin.tenantId!, { cnpjBase: '12345678' });
    const body = {
      cnpj: '12345678000195',
      legalName: 'ACME LTDA',
      uf: 'SP',
      environment: 1,
      certificateId: cert.id,
      initialUltNsu: 1200,
    };
    expect(
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/companies',
          headers: { cookie: member.cookie },
          payload: body,
        })
      ).statusCode,
    ).toBe(403);
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/companies',
      headers: { cookie: admin.cookie },
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ cnpj: '12345678000195', initialUltNsu: 1200, active: true });
  });

  it('lists and reads only own companies; another tenant id → 404', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    await createCompany(t.db, b.tenantId!, { cnpj: '98765432000198' });
    const list = await t.app.inject({
      method: 'GET',
      url: '/api/companies',
      headers: { cookie: a.cookie },
    });
    expect(list.json().items.map((x: { id: string }) => x.id)).toEqual([c.id]);
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `/api/companies/${c.id}`,
          headers: { cookie: a.cookie },
        })
      ).statusCode,
    ).toBe(200);
    const foreign = await t.app.inject({
      method: 'GET',
      url: `/api/companies/${c.id}`,
      headers: { cookie: b.cookie },
    });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json().error).toEqual({ code: 'NOT_FOUND', message: 'Empresa não encontrada.' });
  });

  it('POST /lookup returns registry data or the pt-BR outage message', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const ok = await t.app.inject({
      method: 'POST',
      url: '/api/companies/lookup',
      headers: { cookie: admin.cookie },
      payload: { cnpj: '12.345.678/0001-95' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ ...REGISTRY_SAMPLE, cnpj: '12345678000195' });
    t.registry.error = new AppError(
      'REGISTRY_UNAVAILABLE',
      'Não foi possível consultar a Receita agora. Preencha os dados manualmente ou tente novamente.',
      503,
    );
    const down = await t.app.inject({
      method: 'POST',
      url: '/api/companies/lookup',
      headers: { cookie: admin.cookie },
      payload: { cnpj: '98765432000198' },
    });
    expect(down.statusCode).toBe(503);
    expect(down.json().error.message).toBe(
      'Não foi possível consultar a Receita agora. Preencha os dados manualmente ou tente novamente.',
    );
  });

  it('PATCH and refresh-registry update the company', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const c = await createCompany(t.db, admin.tenantId!);
    const p = await t.app.inject({
      method: 'PATCH',
      url: `/api/companies/${c.id}`,
      headers: { cookie: admin.cookie },
      payload: { tradeName: 'ACME' },
    });
    expect(p.json().tradeName).toBe('ACME');
    const r = await t.app.inject({
      method: 'POST',
      url: `/api/companies/${c.id}/refresh-registry`,
      headers: { cookie: admin.cookie },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().registryFetchedAt).toBe('2026-11-27T12:00:00.000Z');
  });
});
