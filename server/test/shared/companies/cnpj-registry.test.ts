import { describe, expect, it, vi } from 'vitest';
import { BrasilApiProvider } from '../../../src/shared/companies/brasilapi-provider.js';
import { SerproProvider } from '../../../src/shared/companies/serpro-provider.js';
import { createRegistryProvider } from '../../../src/shared/companies/cnpj-registry.js';
import { AppError } from '../../../src/shared/http/errors.js';

const UNAVAILABLE =
  'Não foi possível consultar a Receita agora. Preencha os dados manualmente ou tente novamente.';
const providerWith = (impl: () => Promise<Response>) =>
  new BrasilApiProvider({ fetch: vi.fn(impl) as unknown as typeof fetch });

describe('registry errors', () => {
  it.each([
    ['HTTP 500', () => Promise.resolve(new Response('erro', { status: 500 }))],
    ['HTTP 429', () => Promise.resolve(new Response('', { status: 429 }))],
    ['network failure', () => Promise.reject(new TypeError('fetch failed'))],
    ['timeout', () => Promise.reject(new DOMException('timeout', 'TimeoutError'))],
    ['invalid JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
  ])('%s → 503 REGISTRY_UNAVAILABLE', async (_l, impl) => {
    await expect(providerWith(impl).lookup('12345678000195')).rejects.toMatchObject({
      code: 'REGISTRY_UNAVAILABLE',
      status: 503,
      message: UNAVAILABLE,
    });
  });

  it('HTTP 404 → 404 NOT_FOUND', async () => {
    await expect(
      providerWith(() => Promise.resolve(new Response('{}', { status: 404 }))).lookup(
        '12345678000195',
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
      message: 'CNPJ não encontrado na Receita Federal.',
    });
  });

  it('invalid CNPJ → 400 without calling fetch', async () => {
    const fetchMock = vi.fn();
    const p = new BrasilApiProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(p.lookup('12345678000100')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      message: 'CNPJ inválido. Verifique os 14 dígitos.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Serpro stub is not configured', async () => {
    const err = await new SerproProvider().lookup('12345678000195').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({
      code: 'REGISTRY_UNAVAILABLE',
      status: 503,
      message: 'A consulta pela Serpro ainda não está configurada. Preencha os dados manualmente.',
    });
  });

  it('factory picks the provider from config', () => {
    expect(createRegistryProvider({ companyRegistryProvider: 'brasilapi' })).toBeInstanceOf(
      BrasilApiProvider,
    );
    expect(createRegistryProvider({ companyRegistryProvider: 'serpro' })).toBeInstanceOf(
      SerproProvider,
    );
  });
});
