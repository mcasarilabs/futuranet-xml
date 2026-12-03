import type { CompanyView } from '../api/types';
import { formatCnpj } from '../format';
import { t } from '../messages';

export function companyOptionLabel(c: Pick<CompanyView, 'isHeadOffice' | 'cnpj'>): string {
  return t('company.option', {
    kind: c.isHeadOffice ? t('company.headOffice') : t('company.branch'),
    cnpj: formatCnpj(c.cnpj),
  });
}

export function companyShortLabel(c: { isHeadOffice: boolean; tradeName: string | null }): string {
  if (c.isHeadOffice) return t('company.headOffice');
  return c.tradeName ? t('company.branchNamed', { name: c.tradeName }) : t('company.branch');
}
