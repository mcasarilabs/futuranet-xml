import { lte } from 'drizzle-orm';
import { certificates } from '../../../shared/companies/tables.js';
import { formatDateTimePt, msg } from '../../../shared/i18n/messages.pt-BR.js';
import { NotificationService } from '../../../shared/notifications/notification-service.js';
import type { JobDefinition, ModuleDeps } from '../../../shared/module.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

type CertKind = 'CERT_EXPIRED' | 'CERT_EXPIRING_7' | 'CERT_EXPIRING_15' | 'CERT_EXPIRING_30';

function kindFor(validTo: Date, now: Date): CertKind | null {
  const left = validTo.getTime() - now.getTime();
  if (left <= 0) return 'CERT_EXPIRED';
  if (left <= 7 * DAY_MS) return 'CERT_EXPIRING_7';
  if (left <= 15 * DAY_MS) return 'CERT_EXPIRING_15';
  if (left <= 30 * DAY_MS) return 'CERT_EXPIRING_30';
  return null;
}

/** Cross-tenant read (CLAUDE.md §2.6): creates the most severe pending expiry notification per certificate. */
export async function runCertExpiryCheck(deps: ModuleDeps): Promise<{ created: number }> {
  const now = deps.clock.now();
  const rows = await deps.db
    .select({
      tenantId: certificates.tenantId,
      commonName: certificates.commonName,
      validTo: certificates.validTo,
    })
    .from(certificates)
    .where(lte(certificates.validTo, new Date(now.getTime() + 30 * DAY_MS)));
  const notifications = new NotificationService(deps.db, deps.clock);
  let created = 0;
  for (const cert of rows) {
    const kind = kindFor(cert.validTo, now);
    if (!kind) continue;
    const messagePt = msg(`notification.${kind}`, {
      commonName: cert.commonName,
      validTo: formatDateTimePt(cert.validTo),
    });
    if (await notifications.createOnce(cert.tenantId, { kind, companyId: null, messagePt })) {
      created += 1;
    }
  }
  return { created };
}

/** Runs the check at most once per hour (by the injected clock). */
export function createCertExpiryJob(): JobDefinition {
  let lastRun: number | null = null;
  return {
    name: 'xml-manager.cert-expiry',
    async run(deps) {
      const now = deps.clock.now().getTime();
      if (lastRun !== null && now - lastRun < HOUR_MS) return;
      lastRun = now;
      await runCertExpiryCheck(deps);
    },
  };
}
