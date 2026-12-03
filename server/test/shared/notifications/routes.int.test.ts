import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from '../../../src/shared/notifications/notification-service.js';
import { buildTestApp, signIn, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';

describe('notifications', () => {
  let t: TestApp;
  let svc: NotificationService;
  beforeAll(async () => {
    t = await buildTestApp();
    svc = new NotificationService(t.db, t.clock);
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('lists the tenant notifications newest first with unread count', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    await svc.create(a.tenantId!, { kind: 'SEFAZ_UNAVAILABLE', messagePt: 'Primeira' });
    t.clock.advanceMinutes(1);
    await svc.create(a.tenantId!, { kind: 'SYNC_PAUSED_AUTH', messagePt: 'Segunda' });
    await svc.create(b.tenantId!, { kind: 'SEFAZ_UNAVAILABLE', messagePt: 'De outro cliente' });
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/notifications',
      headers: { cookie: a.cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ page: 1, pageSize: 25, total: 2, unreadCount: 2 });
    expect(body.items.map((n: { message: string }) => n.message)).toEqual(['Segunda', 'Primeira']);
    expect(body.items[0]).toMatchObject({
      kind: 'SYNC_PAUSED_AUTH',
      companyId: null,
      readAt: null,
      createdAt: '2026-11-27T12:01:00.000Z',
    });
  });

  it('marks as read (idempotent) and filters unreadOnly', async () => {
    const a = await signIn(t, { role: 'member' });
    const id = await svc.create(a.tenantId!, { kind: 'SEFAZ_UNAVAILABLE', messagePt: 'Aviso' });
    for (let i = 0; i < 2; i++) {
      const r = await t.app.inject({
        method: 'POST',
        url: `/api/notifications/${id}/read`,
        headers: { cookie: a.cookie },
      });
      expect(r.statusCode).toBe(204);
    }
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/notifications?unreadOnly=true',
      headers: { cookie: a.cookie },
    });
    expect(res.json()).toMatchObject({ total: 0, unreadCount: 0 });
  });

  it('returns 404 for another tenant notification and 403 for PLATFORM users', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'admin' });
    const id = await svc.create(a.tenantId!, { kind: 'SEFAZ_UNAVAILABLE', messagePt: 'Aviso' });
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/notifications/${id}/read`,
      headers: { cookie: b.cookie },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toEqual({ code: 'NOT_FOUND', message: 'Notificação não encontrada.' });
    const p = await signIn(t, { kind: 'PLATFORM' });
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: '/api/notifications',
          headers: { cookie: p.cookie },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('createOnce does not duplicate the same tenant+kind+company+message', async () => {
    const a = await signIn(t, { role: 'member' });
    const n = { kind: 'CERT_EXPIRING_30', messagePt: 'Vence em breve' };
    expect(await svc.createOnce(a.tenantId!, n)).toBe(true);
    expect(await svc.createOnce(a.tenantId!, n)).toBe(false);
  });
});
