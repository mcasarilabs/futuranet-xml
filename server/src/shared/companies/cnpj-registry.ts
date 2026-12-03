import type { AppConfig } from '../config/env.js';
import { BrasilApiProvider } from './brasilapi-provider.js';
import { SerproProvider } from './serpro-provider.js';

export interface CompanyRegistryData {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  registrationStatus: string | null;
  registrationStatusDate: string | null; // YYYY-MM-DD
  openedAt: string | null;
  legalNature: string | null;
  companySize: string | null;
  shareCapital: string | null; // "150000.50"
  isHeadOffice: boolean | null;
  simplesOptant: boolean | null;
  meiOptant: boolean | null;
  mainCnae: { code: string; description: string } | null; // code = 7 digits
  secondaryCnaes: { code: string; description: string }[];
  address: {
    street: string | null;
    number: string | null;
    complement: string | null;
    district: string | null;
    city: string | null;
    uf: string | null;
    zipCode: string | null;
  };
  phone: string | null;
  email: string | null;
  partners: { name: string; role: string }[];
}

export interface CompanyRegistryProvider {
  readonly name: 'brasilapi' | 'serpro';
  lookup(cnpj: string): Promise<CompanyRegistryData>;
}

export function createRegistryProvider(
  config: Pick<AppConfig, 'companyRegistryProvider'>,
  fetchImpl?: typeof fetch,
): CompanyRegistryProvider {
  return config.companyRegistryProvider === 'serpro'
    ? new SerproProvider()
    : new BrasilApiProvider(fetchImpl ? { fetch: fetchImpl } : {});
}
