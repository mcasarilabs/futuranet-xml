import { describe, expect, it } from 'vitest';
import { ApiError } from './client';
import { AUTH_ME_KEY, createQueryClient, shouldRetry } from './query-client';
import {
  ADMIN,
  COMPANY_FILIAL,
  COMPANY_MATRIZ,
  makeDocument,
  VALID_ACCESS_KEY,
} from '../../test/fixtures';
import { isValidAccessKey, isValidCnpj } from '../ids';

describe('createQueryClient', () => {
  it('clears the session when any query fails with 401', async () => {
    const qc = createQueryClient({ retry: false });
    qc.setQueryData(AUTH_ME_KEY, ADMIN);
    await expect(
      qc.fetchQuery({
        queryKey: ['companies'],
        queryFn: () =>
          Promise.reject(new ApiError('Sessão expirada. Entre novamente.', 'UNAUTHENTICATED', 401)),
      }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(qc.getQueryData(AUTH_ME_KEY)).toBeNull();
  });

  it('keeps the session on other errors', async () => {
    const qc = createQueryClient({ retry: false });
    qc.setQueryData(AUTH_ME_KEY, ADMIN);
    await expect(
      qc.fetchQuery({
        queryKey: ['users'],
        queryFn: () => Promise.reject(new ApiError('Acesso negado.', 'FORBIDDEN', 403)),
      }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(qc.getQueryData(AUTH_ME_KEY)).toEqual(ADMIN);
  });

  it('retries only server and network errors, at most twice', () => {
    expect(shouldRetry(0, new ApiError('x', 'NOT_FOUND', 404))).toBe(false);
    expect(shouldRetry(0, new ApiError('x', 'INTERNAL', 503))).toBe(true);
    expect(shouldRetry(0, new ApiError('x', 'NETWORK', 0))).toBe(true);
    expect(shouldRetry(2, new ApiError('x', 'INTERNAL', 503))).toBe(false);
  });

  it('ships fixtures with valid identifiers', () => {
    expect(isValidCnpj(COMPANY_MATRIZ.cnpj)).toBe(true);
    expect(isValidCnpj(COMPANY_FILIAL.cnpj)).toBe(true);
    expect(isValidAccessKey(VALID_ACCESS_KEY)).toBe(true);
    expect(makeDocument().chNFe).toBe(VALID_ACCESS_KEY);
  });
});
