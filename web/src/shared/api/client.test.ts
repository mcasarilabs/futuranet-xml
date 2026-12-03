import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiDownload, apiGet, apiSend, apiUpload } from './client';
import { apiError, mockApi, mockResponse } from '../../test/mock-api';

describe('api client', () => {
  it('GETs /api paths with a query string, skipping empty values', async () => {
    const api = mockApi({
      'GET /api/xml-manager/documents': { items: [], page: 2, pageSize: 25, total: 0 },
    });
    const result = await apiGet<{ page: number }>('/xml-manager/documents', {
      page: 2,
      companyId: undefined,
      emitter: '',
    });
    expect(result.page).toBe(2);
    const call = api.calls[0];
    expect(call?.path).toBe('/api/xml-manager/documents');
    expect(call?.query.get('page')).toBe('2');
    expect(call?.query.has('companyId')).toBe(false);
    expect(call?.query.has('emitter')).toBe(false);
  });

  it('sends JSON bodies with same-origin credentials on mutations', async () => {
    const api = mockApi({
      'POST /api/auth/login': (req: { body: unknown }) => ({ echo: req.body }),
    });
    const result = await apiSend<{ echo: unknown }>('POST', '/auth/login', {
      email: 'a@b.com',
      password: 'x',
    });
    expect(result.echo).toEqual({ email: 'a@b.com', password: 'x' });
    expect(api.calls[0]?.headers.get('content-type')).toBe('application/json');
    expect(api.calls[0]?.credentials).toBe('same-origin');
  });

  it('sends {} when a mutation has no body and returns undefined on 204', async () => {
    const api = mockApi({ 'POST /api/auth/logout': mockResponse(204) });
    await expect(apiSend('POST', '/auth/logout')).resolves.toBeUndefined();
    expect(api.calls[0]?.body).toEqual({});
  });

  it('throws ApiError carrying the server pt-BR message', async () => {
    mockApi({
      'POST /api/xml-manager/companies/:id/lookups/access-key': apiError(
        409,
        'COMPANY_LOCKED',
        'CNPJ bloqueado pela SEFAZ até 12:05.',
        { until: '2026-11-29T15:05:00.000Z' },
      ),
    });
    const error = await apiSend('POST', '/xml-manager/companies/c-1/lookups/access-key', {
      chNFe: '1',
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: 'COMPANY_LOCKED',
      status: 409,
      message: 'CNPJ bloqueado pela SEFAZ até 12:05.',
      details: { until: '2026-11-29T15:05:00.000Z' },
    });
  });

  it('falls back to a generic pt-BR message when the error body is not JSON', async () => {
    mockApi({ 'GET /api/companies': () => new Response('Bad Gateway', { status: 502 }) });
    await expect(apiGet('/companies')).rejects.toMatchObject({
      code: 'INTERNAL',
      status: 502,
      message: 'Ocorreu um erro inesperado. Tente novamente.',
    });
  });

  it('maps network failures to ApiError NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiGet('/companies')).rejects.toMatchObject({
      code: 'NETWORK',
      status: 0,
      message: 'Não foi possível conectar ao servidor. Verifique sua conexão.',
    });
  });

  it('uploads FormData without forcing a content type', async () => {
    const api = mockApi({ 'POST /api/certificates': { id: 'cert-9' } });
    const form = new FormData();
    form.append('password', 'segredo');
    await expect(apiUpload<{ id: string }>('/certificates', form)).resolves.toEqual({
      id: 'cert-9',
    });
    expect(api.calls[0]?.body).toBeInstanceOf(FormData);
    expect(api.calls[0]?.headers.has('content-type')).toBe(false);
  });

  it('downloads a binary response as a named file', async () => {
    const api = mockApi({
      'POST /api/xml-manager/documents/export': () => new Response('PK', { status: 200 }),
    });
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:mock'), revokeObjectURL: vi.fn() });
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    await apiDownload('/xml-manager/documents/export', { ids: ['doc-1'] }, 'xmls.zip');
    expect(click).toHaveBeenCalledTimes(1);
    expect(names).toEqual(['xmls.zip']);
    expect(api.calls[0]?.body).toEqual({ ids: ['doc-1'] });
    click.mockRestore();
  });
});
