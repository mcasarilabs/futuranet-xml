import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import type { CompanyRegistryData, CompanyRegistryProvider } from './cnpj-registry.js';

/** Placeholder until the Serpro CNPJ API contract is configured. */
export class SerproProvider implements CompanyRegistryProvider {
  readonly name = 'serpro' as const;

  lookup(_cnpj: string): Promise<CompanyRegistryData> {
    return Promise.reject(
      new AppError('REGISTRY_UNAVAILABLE', msg('registry.serproNotConfigured'), 503),
    );
  }
}
