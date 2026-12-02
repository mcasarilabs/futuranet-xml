import { and, eq } from 'drizzle-orm';
import { companies } from '../../../shared/companies/tables.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { Uf } from '../../../shared/ids/uf.js';
import type { Environment } from '../domain/document-types.js';
import type { SyncState } from '../domain/sync-state.js';
import { xmSyncState } from './tables.js';

export interface SyncStateRecord extends SyncState {
  tenantId: string;
  leaseOwner: string | null;
  leaseUntil: Date | null;
  lastSuccessAt: Date | null;
}

export interface CompanySyncContext {
  tenantId: string;
  companyId: string;
  cnpj: string;
  uf: Uf;
  environment: Environment;
  active: boolean;
}

function toRecord(row: typeof xmSyncState.$inferSelect): SyncStateRecord {
  return {
    companyId: row.companyId,
    tenantId: row.tenantId,
    status: row.status,
    localUltNsu: row.localUltNsu,
    maxNsu: row.maxNsu,
    distNotBefore: row.distNotBefore,
    lockedUntil: row.lockedUntil,
    backoffUntil: row.backoffUntil,
    backoffAttempts: row.backoffAttempts,
    recoveryTargetNsu: row.recoveryTargetNsu,
    resumeStatus: row.resumeStatus,
    pauseReason: row.pauseReason,
    lastCStat: row.lastCstat,
    lastXMotivo: row.lastXmotivo,
    leaseOwner: row.leaseOwner,
    leaseUntil: row.leaseUntil,
    lastSuccessAt: row.lastSuccessAt,
  };
}

/** Persistence of the per-CNPJ sync state. `db` may be a transaction. */
export class SyncStateRepo {
  constructor(private readonly db: Database) {}

  async find(tenantId: string, companyId: string): Promise<SyncStateRecord | null> {
    const [row] = await this.db
      .select()
      .from(xmSyncState)
      .where(and(eq(xmSyncState.companyId, companyId), eq(xmSyncState.tenantId, tenantId)));
    return row ? toRecord(row) : null;
  }

  /** SELECT … FOR UPDATE: serializes every dispatcher of this CNPJ. Call inside a transaction. */
  async getForUpdate(tenantId: string, companyId: string): Promise<SyncStateRecord> {
    const [row] = await this.db
      .select()
      .from(xmSyncState)
      .where(and(eq(xmSyncState.companyId, companyId), eq(xmSyncState.tenantId, tenantId)))
      .for('update');
    if (!row) throw new AppError('NOT_FOUND', msg('errors.notFound'), 404);
    return toRecord(row);
  }

  /** Writes every SyncState column plus updatedAt. Leases are never touched here. */
  async save(
    tenantId: string,
    state: SyncState,
    now: Date,
    extra: { lastSuccessAt?: Date } = {},
  ): Promise<void> {
    await this.db
      .update(xmSyncState)
      .set({
        status: state.status,
        localUltNsu: state.localUltNsu,
        maxNsu: state.maxNsu,
        distNotBefore: state.distNotBefore,
        lockedUntil: state.lockedUntil,
        backoffUntil: state.backoffUntil,
        backoffAttempts: state.backoffAttempts,
        recoveryTargetNsu: state.recoveryTargetNsu,
        resumeStatus: state.resumeStatus,
        pauseReason: state.pauseReason,
        lastCstat: state.lastCStat,
        lastXmotivo: state.lastXMotivo,
        ...(extra.lastSuccessAt ? { lastSuccessAt: extra.lastSuccessAt } : {}),
        updatedAt: now,
      })
      .where(and(eq(xmSyncState.companyId, state.companyId), eq(xmSyncState.tenantId, tenantId)));
  }

  /** Cross-tenant: call only from jobs/ (CLAUDE.md §2.6). */
  async companyContext(companyId: string): Promise<CompanySyncContext | null> {
    const [row] = await this.db
      .select({
        tenantId: companies.tenantId,
        companyId: companies.id,
        cnpj: companies.cnpj,
        uf: companies.uf,
        environment: companies.environment,
        active: companies.active,
      })
      .from(companies)
      .where(eq(companies.id, companyId));
    return row ? { ...row, uf: row.uf as Uf } : null;
  }
}
