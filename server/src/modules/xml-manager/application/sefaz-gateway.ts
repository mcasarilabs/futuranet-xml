import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { formatDateTimePt, msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { QueryType, RequestOrigin } from '../domain/document-types.js';
import { decideQuota } from '../domain/quota.js';
import type { SyncStatus } from '../domain/sync-state.js';
import { SefazRequestRepo } from '../infra/sefaz-request-repo.js';
import { type SyncStateRecord, SyncStateRepo } from '../infra/sync-state-repo.js';
import { sefazUrl } from '../sefaz/endpoints.js';
import type { SigningKey } from '../sefaz/signer.js';
import { DIST_SOAP_ACTION, EVENT_SOAP_ACTION } from '../sefaz/soap.js';
import type { SefazCertificate, SefazHttpResponse, SefazTransport } from '../sefaz/transport.js';

export type DispatchRejection =
  | { reason: 'COMPANY_LOCKED'; until: Date }
  | { reason: 'COMPANY_BACKOFF'; until: Date }
  | { reason: 'COMPANY_PAUSED'; status: SyncStatus }
  | { reason: 'WINDOW_NOT_OPEN'; until: Date }
  | { reason: 'QUOTA_EXCEEDED'; used: number; limit: number; retryAt: Date }
  | { reason: 'LEASE_NOT_HELD' };

export interface DispatchInput {
  tenantId: string;
  companyId: string;
  queryType: QueryType;
  origin: RequestOrigin;
  /** Required for DIST_NSU: the worker that holds the company's lease. */
  workerId?: string;
  requestNsu?: number;
  chNFe?: string;
  /** The full SOAP envelope. */
  body: string;
  service: 'DIST' | 'EVENT';
}

export type DispatchOutcome =
  | { ok: false; rejection: DispatchRejection }
  | { ok: true; requestId: string; response: SefazHttpResponse }
  | { ok: true; requestId: string; transportError: string };

/** Structurally satisfied by shared/companies CertificateService. */
export interface CertificateVault {
  forCompany(tenantId: string, companyId: string): Promise<SefazCertificate & SigningKey>;
}

/** Maps a gateway rejection to the pt-BR AppError that API callers throw. */
export function rejectionToAppError(r: DispatchRejection): AppError {
  switch (r.reason) {
    case 'COMPANY_LOCKED':
      return new AppError(
        'COMPANY_LOCKED',
        msg('errors.companyLocked', { until: formatDateTimePt(r.until) }),
        409,
        { until: r.until.toISOString() },
      );
    case 'COMPANY_BACKOFF':
      return new AppError(
        'COMPANY_LOCKED',
        msg('errors.companyBackoff', { until: formatDateTimePt(r.until) }),
        409,
        { until: r.until.toISOString() },
      );
    case 'COMPANY_PAUSED':
      return new AppError('COMPANY_PAUSED', msg('errors.companyPaused'), 409, { status: r.status });
    case 'WINDOW_NOT_OPEN':
      return new AppError(
        'COMPANY_LOCKED',
        msg('errors.windowNotOpen', { until: formatDateTimePt(r.until) }),
        409,
        { until: r.until.toISOString() },
      );
    case 'QUOTA_EXCEEDED':
      return new AppError(
        'QUOTA_EXCEEDED',
        msg('errors.quotaExceeded', {
          used: r.used,
          limit: r.limit,
          retryAt: formatDateTimePt(r.retryAt),
        }),
        429,
        { used: r.used, limit: r.limit, retryAt: r.retryAt.toISOString() },
      );
    case 'LEASE_NOT_HELD':
      return new AppError('CONFLICT', msg('errors.conflict'), 409);
  }
}

const PAUSED_STATUSES: readonly SyncStatus[] = ['PAUSED_AUTH', 'PAUSED_AUDIT', 'DISABLED'];
const DIST_BLOCKING_STATUSES: readonly SyncStatus[] = ['LOCKED_656', 'RECOVERING_GAPS', 'BACKOFF'];

function isAfter(at: Date | null, now: Date): at is Date {
  return at !== null && at.getTime() > now.getTime();
}

export interface SefazGatewayDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  transport: SefazTransport;
  certificates: CertificateVault;
}

/**
 * THE single choke point for outbound SEFAZ calls (CLAUDE.md §4.1). It checks every anti-abuse
 * rule while holding the company's sync-state row lock, commits the IN_FLIGHT request row
 * BEFORE the HTTP call, and only then talks to SEFAZ.
 */
export class SefazGateway {
  constructor(private readonly deps: SefazGatewayDeps) {}

  async dispatch(input: DispatchInput): Promise<DispatchOutcome> {
    const { db, clock, config, transport, certificates } = this.deps;

    const context = await new SyncStateRepo(db).companyContext(input.companyId);
    if (!context || context.tenantId !== input.tenantId) {
      throw new AppError('NOT_FOUND', msg('errors.notFound'), 404);
    }
    // Loaded BEFORE reserving: a broken certificate must never consume quota.
    const credentials = await certificates.forCompany(input.tenantId, input.companyId);

    const reservation = await db.transaction(
      async (tx): Promise<{ rejection: DispatchRejection } | { requestId: string }> => {
        const state = await new SyncStateRepo(tx).getForUpdate(input.tenantId, input.companyId);
        const now = clock.now();
        const requests = new SefazRequestRepo(tx);
        const rejection =
          this.checkReservation(state, input, now) ?? (await this.checkQuota(requests, input, now));
        if (rejection) return { rejection };
        const requestId = await requests.insertInFlight(input.tenantId, {
          companyId: input.companyId,
          service: input.service === 'DIST' ? 'DIST_DFE' : 'RECEPCAO_EVENTO',
          queryType: input.queryType,
          origin: input.origin,
          requestNsu: input.requestNsu ?? null,
          chNfe: input.chNFe ?? null,
          startedAt: now,
        });
        return { requestId };
      },
    );
    if ('rejection' in reservation) return { ok: false, rejection: reservation.rejection };

    // Outside the transaction: the reservation is already committed.
    const requests = new SefazRequestRepo(db);
    let response: SefazHttpResponse;
    try {
      response = await transport.post({
        url: sefazUrl(config, input.service, context.environment),
        soapAction: input.service === 'DIST' ? DIST_SOAP_ACTION : EVENT_SOAP_ACTION,
        body: input.body,
        certificate: {
          pfx: credentials.pfx,
          passphrase: credentials.passphrase,
          fingerprint: credentials.fingerprint,
        },
        timeoutMs: 60_000,
      });
    } catch (error) {
      // SEFAZ may or may not have processed it: the row stays in the quota ledger.
      const message = error instanceof Error ? error.message : String(error);
      await requests.finish(reservation.requestId, {
        status: 'TRANSPORT_ERROR',
        finishedAt: clock.now(),
        errorMessage: message,
      });
      return { ok: true, requestId: reservation.requestId, transportError: message };
    }
    await requests.setLatency(reservation.requestId, response.latencyMs);
    return { ok: true, requestId: reservation.requestId, response };
  }

  /** Completes the request row once the caller has interpreted the response. */
  async recordResult(
    requestId: string,
    r: {
      cStat: string | null;
      xMotivo: string | null;
      ultNsu: number | null;
      maxNsu: number | null;
      docCount: number | null;
      error?: string;
    },
  ): Promise<void> {
    await new SefazRequestRepo(this.deps.db).finish(requestId, {
      status: r.error ? 'TRANSPORT_ERROR' : 'COMPLETED',
      finishedAt: this.deps.clock.now(),
      cStat: r.cStat,
      xMotivo: r.xMotivo,
      ultNsu: r.ultNsu,
      maxNsu: r.maxNsu,
      docCount: r.docCount,
      errorMessage: r.error ?? null,
    });
  }

  /** Rule 4: consNSU + consChNFe share a rolling-hour quota (recovery gets a smaller share). */
  private async checkQuota(
    requests: SefazRequestRepo,
    input: DispatchInput,
    now: Date,
  ): Promise<DispatchRejection | null> {
    if (input.queryType !== 'CONS_NSU' && input.queryType !== 'CONS_CH_NFE') return null;
    const { config } = this.deps;
    const limit =
      input.origin === 'RECOVERY' ? config.recoveryQuotaPerHour : config.pointQuotaPerHour;
    const starts = await requests.listPointQueryStarts(
      input.tenantId,
      input.companyId,
      new Date(now.getTime() - 3_600_000),
    );
    const decision = decideQuota(starts, limit, now);
    if (decision.allowed || decision.retryAt === null) return null;
    return {
      reason: 'QUOTA_EXCEEDED',
      used: decision.used,
      limit: decision.limit,
      retryAt: decision.retryAt,
    };
  }

  private checkReservation(
    state: SyncStateRecord,
    input: DispatchInput,
    now: Date,
  ): DispatchRejection | null {
    if (isAfter(state.lockedUntil, now)) {
      return { reason: 'COMPANY_LOCKED', until: state.lockedUntil };
    }
    if (isAfter(state.backoffUntil, now)) {
      return { reason: 'COMPANY_BACKOFF', until: state.backoffUntil };
    }
    if (PAUSED_STATUSES.includes(state.status)) {
      return { reason: 'COMPANY_PAUSED', status: state.status };
    }
    if (input.queryType === 'DIST_NSU') {
      if (isAfter(state.distNotBefore, now)) {
        return { reason: 'WINDOW_NOT_OPEN', until: state.distNotBefore };
      }
      if (DIST_BLOCKING_STATUSES.includes(state.status)) {
        return { reason: 'COMPANY_PAUSED', status: state.status };
      }
      const holdsLease =
        input.workerId !== undefined &&
        state.leaseOwner === input.workerId &&
        isAfter(state.leaseUntil, now);
      if (!holdsLease) return { reason: 'LEASE_NOT_HELD' };
    }
    return null;
  }
}
