import type { AppConfig } from '../../../shared/config/env.js';
import type { Environment } from '../domain/document-types.js';

/** Resolves the SEFAZ endpoint for a service and environment (tpAmb) from configuration. */
export function sefazUrl(config: AppConfig, service: 'DIST' | 'EVENT', tpAmb: Environment): string {
  const urls = config.sefazUrls;
  if (service === 'DIST') return tpAmb === 1 ? urls.distProd : urls.distHom;
  return tpAmb === 1 ? urls.eventProd : urls.eventHom;
}
