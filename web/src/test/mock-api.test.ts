import { describe, expect, it } from 'vitest';
import { mockApi } from './mock-api';

describe('mockApi', () => {
  it('matches :param routes and records params and query', async () => {
    const api = mockApi({ 'GET /api/xml-manager/companies/:id/sync-state': { status: 'ACTIVE' } });
    const res = await fetch('/api/xml-manager/companies/c-1/sync-state?x=1');
    expect(await res.json()).toEqual({ status: 'ACTIVE' });
    expect(api.callsTo('GET /api/xml-manager/companies/:id/sync-state')[0]).toMatchObject({
      params: { id: 'c-1' },
    });
    expect(api.calls[0]?.query.get('x')).toBe('1');
  });

  it('passes the parsed JSON body to function handlers and lets tests replace a route', async () => {
    const api = mockApi({ 'PATCH /api/settings': (req: { body: unknown }) => req.body });
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ manualCiencia: true }),
    });
    expect(await res.json()).toEqual({ manualCiencia: true });
    api.set('PATCH /api/settings', { manualCiencia: false });
    const again = await fetch('/api/settings', { method: 'PATCH', body: '{}' });
    expect(await again.json()).toEqual({ manualCiencia: false });
  });

  it('answers 404 with an error body for unmocked routes', async () => {
    mockApi({});
    const res = await fetch('/api/unknown');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Unmocked route: GET /api/unknown' },
    });
  });
});
