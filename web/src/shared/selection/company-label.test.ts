import { describe, expect, it } from 'vitest';
import { companyOptionLabel, companyShortLabel } from './company-label';
import { COMPANY_FILIAL, COMPANY_MATRIZ } from '../../test/fixtures';

describe('company labels', () => {
  it('builds the selector option label', () => {
    expect(companyOptionLabel(COMPANY_MATRIZ)).toBe('Matriz • CNPJ 12.345.678/0001-95');
    expect(companyOptionLabel(COMPANY_FILIAL)).toBe('Filial • CNPJ 12.345.678/0002-76');
  });
  it('builds the short label used in status rows', () => {
    expect(companyShortLabel(COMPANY_MATRIZ)).toBe('Matriz');
    expect(companyShortLabel(COMPANY_FILIAL)).toBe('Filial Santos');
    expect(companyShortLabel({ isHeadOffice: false, tradeName: null })).toBe('Filial');
  });
});
