import { and, eq, sql } from 'drizzle-orm';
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

  /**
   * Cross-tenant: call only from jobs/ (CLAUDE.md §2.6). Brings xm_sync_state in line with
   * `companies`: creates missing rows (seeded from initial_ult_nsu), disables deactivated
   * companies (remembering the previous status in resume_status and clearing the lease),
   * re-activates them to that status, and copies a changed initial_ult_nsu into local_ult_nsu
   * only while no SEFAZ request has ever been sent for the company.
   */
  async ensureForAllCompanies(
    now: Date,
  ): Promise<{ created: number; disabled: number; reactivated: number; seeded: number }> {
    const at = sql`${now.toISOString()}::timestamptz`;
    return this.db.transaction(async (tx) => {
      const created = await tx.execute(sql`
        INSERT INTO xm_sync_state (company_id, tenant_id, status, local_ult_nsu, backoff_attempts, created_at)
        SELECT c.id, c.tenant_id, CASE WHEN c.active THEN 'ACTIVE' ELSE 'DISABLED' END, c.initial_ult_nsu, 0, ${at}
        FROM companies c
        ON CONFLICT (company_id) DO NOTHING`);
      const disabled = await tx.execute(sql`
        UPDATE xm_sync_state s
        SET resume_status = CASE WHEN s.status = 'BACKOFF' THEN s.resume_status ELSE s.status END,
            status = 'DISABLED', lease_owner = NULL, lease_until = NULL, updated_at = ${at}
        FROM companies c
        WHERE c.id = s.company_id AND NOT c.active AND s.status <> 'DISABLED'`);
      const reactivated = await tx.execute(sql`
        UPDATE xm_sync_state s
        SET status = COALESCE(s.resume_status, 'ACTIVE'), resume_status = NULL, updated_at = ${at}
        FROM companies c
        WHERE c.id = s.company_id AND c.active AND s.status = 'DISABLED'`);
      const seeded = await tx.execute(sql`
        UPDATE xm_sync_state s
        SET local_ult_nsu = c.initial_ult_nsu, updated_at = ${at}
        FROM companies c
        WHERE c.id = s.company_id AND s.local_ult_nsu <> c.initial_ult_nsu
          AND NOT EXISTS (SELECT 1 FROM xm_sefaz_requests r WHERE r.company_id = s.company_id)`);
      return {
        created: created.rowCount ?? 0,
        disabled: disabled.rowCount ?? 0,
        reactivated: reactivated.rowCount ?? 0,
        seeded: seeded.rowCount ?? 0,
      };
    });
  }
}
