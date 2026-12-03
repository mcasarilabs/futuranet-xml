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

  /**
   * Cross-tenant: call only from jobs/ (CLAUDE.md §2.6). Atomically claims one company whose
   * distNSU may run now (ACTIVE, or WAITING_WINDOW past dist_not_before; no lock, no backoff, no
   * live lease) and gives it a lease. SKIP LOCKED makes concurrent workers pick different
   * companies; a stale lease (crashed worker) can be re-claimed once it expires.
   */
  async claimForDist(
    workerId: string,
    now: Date,
    leaseMs = 90_000,
    excludeCompanyIds: string[] = [],
  ): Promise<{ tenantId: string; companyId: string } | null> {
    const at = sql`${now.toISOString()}::timestamptz`;
    const until = sql`${new Date(now.getTime() + leaseMs).toISOString()}::timestamptz`;
    // Drizzle expands JS arrays into parenthesised lists, so the exclusion is built explicitly.
    const exclusion =
      excludeCompanyIds.length > 0
        ? sql`AND company_id NOT IN (${sql.join(
            excludeCompanyIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`
        : sql``;
    const result = await this.db.execute(sql`
      UPDATE xm_sync_state SET lease_owner = ${workerId}, lease_until = ${until}, updated_at = ${at}
      WHERE company_id = (
        SELECT company_id FROM xm_sync_state
        WHERE status IN ('ACTIVE', 'WAITING_WINDOW')
          AND (dist_not_before IS NULL OR dist_not_before <= ${at})
          AND (locked_until IS NULL OR locked_until <= ${at})
          AND (backoff_until IS NULL OR backoff_until <= ${at})
          AND (lease_until IS NULL OR lease_until <= ${at})
          ${exclusion}
        ORDER BY last_success_at NULLS FIRST, company_id
        LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING tenant_id, company_id`);
    const row = result.rows[0] as { tenant_id: string; company_id: string } | undefined;
    return row ? { tenantId: row.tenant_id, companyId: row.company_id } : null;
  }

  /**
   * Cross-tenant: call only from jobs/ (CLAUDE.md §2.6). Like claimForDist, but for companies in
   * RECOVERING_GAPS whose lock and backoff have passed and that have no live lease.
   */
  async claimForRecovery(
    workerId: string,
    now: Date,
    leaseMs = 90_000,
    excludeCompanyIds: string[] = [],
  ): Promise<{ tenantId: string; companyId: string } | null> {
    const at = sql`${now.toISOString()}::timestamptz`;
    const until = sql`${new Date(now.getTime() + leaseMs).toISOString()}::timestamptz`;
    const exclusion =
      excludeCompanyIds.length > 0
        ? sql`AND company_id NOT IN (${sql.join(
            excludeCompanyIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`
        : sql``;
    const result = await this.db.execute(sql`
      UPDATE xm_sync_state SET lease_owner = ${workerId}, lease_until = ${until}, updated_at = ${at}
      WHERE company_id = (
        SELECT company_id FROM xm_sync_state
        WHERE status = 'RECOVERING_GAPS'
          AND (locked_until IS NULL OR locked_until <= ${at})
          AND (backoff_until IS NULL OR backoff_until <= ${at})
          AND (lease_until IS NULL OR lease_until <= ${at})
          ${exclusion}
        ORDER BY company_id
        LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING tenant_id, company_id`);
    const row = result.rows[0] as { tenant_id: string; company_id: string } | undefined;
    return row ? { tenantId: row.tenant_id, companyId: row.company_id } : null;
  }

  /** Cross-tenant. Extends a lease, but only while this worker still holds a live one. */
  async renewLease(
    companyId: string,
    workerId: string,
    now: Date,
    leaseMs = 90_000,
  ): Promise<boolean> {
    const at = sql`${now.toISOString()}::timestamptz`;
    const until = sql`${new Date(now.getTime() + leaseMs).toISOString()}::timestamptz`;
    const result = await this.db.execute(sql`
      UPDATE xm_sync_state SET lease_until = ${until}, updated_at = ${at}
      WHERE company_id = ${companyId}::uuid AND lease_owner = ${workerId} AND lease_until > ${at}`);
    return result.rowCount === 1;
  }

  /** Cross-tenant. A no-op for a worker that does not own the lease. */
  async releaseLease(companyId: string, workerId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE xm_sync_state SET lease_owner = NULL, lease_until = NULL
      WHERE company_id = ${companyId}::uuid AND lease_owner = ${workerId}`);
  }

  /** Cross-tenant. Companies whose lock, backoff or window has expired (input of the TICK job). */
  async listTickCandidates(now: Date): Promise<Array<{ tenantId: string; companyId: string }>> {
    const at = sql`${now.toISOString()}::timestamptz`;
    const result = await this.db.execute(sql`
      SELECT tenant_id, company_id FROM xm_sync_state
      WHERE (status = 'LOCKED_656' AND locked_until <= ${at})
         OR (status = 'BACKOFF' AND backoff_until <= ${at})
         OR (status = 'WAITING_WINDOW' AND dist_not_before <= ${at})
      ORDER BY company_id`);
    return result.rows.map((row) => {
      const r = row as { tenant_id: string; company_id: string };
      return { tenantId: r.tenant_id, companyId: r.company_id };
    });
  }
}
