import { describe, expect, it, vi } from 'vitest';
import {
  BrasilApiProvider,
  mapBrasilApi,
} from '../../../src/shared/companies/brasilapi-provider.js';
import { BRASILAPI_SAMPLE, REGISTRY_SAMPLE } from '../../support/registry-fixtures.js';

describe('BrasilApiProvider', () => {
  it('maps every BrasilAPI field to CompanyRegistryData', () => {
    expect(mapBrasilApi(BRASILAPI_SAMPLE)).toEqual(REGISTRY_SAMPLE);
  });

  it('turns empty strings into null and drops zero CNAEs', () => {
    const data = mapBrasilApi({
      ...BRASILAPI_SAMPLE,
      nome_fantasia: '',
      complemento: '',
      ddd_telefone_1: '',
      email: null,
      identificador_matriz_filial: 2,
      cnae_fiscal: 0,
    });
    expect(data).toMatchObject({
      tradeName: null,
      phone: null,
      email: null,
      isHeadOffice: false,
      mainCnae: null,
    });
    expect(data.address.complement).toBeNull();
  });

  it('GETs https://brasilapi.com.br/api/cnpj/v1/{digits} through the injected fetch', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(BRASILAPI_SAMPLE), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const provider = new BrasilApiProvider({ fetch: fetchMock as unknown as typeof fetch });
    expect(await provider.lookup('12.345.678/0001-95')).toEqual(REGISTRY_SAMPLE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://brasilapi.com.br/api/cnpj/v1/12345678000195');
    expect(new Headers(init.headers).get('accept')).toBe('application/json');
  });
});
