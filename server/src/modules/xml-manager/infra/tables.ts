import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  char,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies } from '../../../shared/companies/tables.js';
import { tenants } from '../../../shared/db/tables/tenants.js';
import type { DocSource, DocType, QueryType, RequestOrigin } from '../domain/document-types.js';
import type { SyncStatus } from '../domain/sync-state.js';

const tz = () => timestamp({ withTimezone: true });
const nsuCol = () => bigint({ mode: 'number' });

export const xmSyncState = pgTable(
  'xm_sync_state',
  {
    companyId: uuid()
      .primaryKey()
      .references(() => companies.id, { onDelete: 'cascade' }),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    status: text().$type<SyncStatus>().notNull(),
    localUltNsu: nsuCol().notNull().default(0),
    maxNsu: nsuCol(),
    distNotBefore: tz(),
    lockedUntil: tz(),
    backoffUntil: tz(),
    backoffAttempts: integer().notNull().default(0),
    recoveryTargetNsu: nsuCol(),
    leaseOwner: text(),
    leaseUntil: tz(),
    lastCstat: text(),
    lastXmotivo: text(),
    lastSuccessAt: tz(),
    pauseReason: text(),
    resumeStatus: text().$type<SyncStatus>(),
    createdAt: tz().notNull().defaultNow(),
    updatedAt: tz(),
  },
  (t) => [
    index('xm_sync_state_status_idx').on(t.status),
    index('xm_sync_state_tenant_idx').on(t.tenantId),
  ],
);

export const xmSefazRequests = pgTable(
  'xm_sefaz_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    service: text().$type<'DIST_DFE' | 'RECEPCAO_EVENTO'>().notNull(),
    queryType: text().$type<QueryType>().notNull(),
    origin: text().$type<RequestOrigin>().notNull(),
    requestNsu: nsuCol(),
    chNfe: char({ length: 44 }),
    status: text().$type<'IN_FLIGHT' | 'COMPLETED' | 'TRANSPORT_ERROR'>().notNull(),
    cStat: text(),
    xMotivo: text(),
    ultNsu: nsuCol(),
    maxNsu: nsuCol(),
    docCount: integer(),
    latencyMs: integer(),
    startedAt: tz().notNull(),
    finishedAt: tz(),
    errorMessage: text(),
    createdAt: tz().notNull().defaultNow(),
    updatedAt: tz(),
  },
  (t) => [
    index('xm_sefaz_requests_company_type_started_idx').on(t.companyId, t.queryType, t.startedAt),
    index('xm_sefaz_requests_tenant_started_idx').on(t.tenantId, t.startedAt),
  ],
);

export const xmDocuments = pgTable(
  'xm_documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    nsu: nsuCol(),
    schema: text().notNull(),
    docType: text().$type<DocType>().notNull(),
    chNfe: char({ length: 44 }),
    cnpjEmit: text(),
    cpfEmit: text(),
    emitName: text(),
    emitIe: text(),
    cnpjDest: text(),
    dhEmi: tz(),
    tpNf: smallint(),
    nNf: text(),
    serie: text(),
    vNf: numeric({ precision: 15, scale: 2 }),
    cSitNfe: smallint(),
    nProt: text(),
    dhRecbto: tz(),
    tpEvento: text(),
    nSeqEvento: smallint(),
    xEvento: text(),
    storageKey: text().notNull(),
    sha256: char({ length: 64 }).notNull(),
    sizeBytes: integer().notNull(),
    decodeFailed: boolean().notNull().default(false),
    source: text().$type<DocSource>().notNull(),
    supersededBy: uuid().references((): AnyPgColumn => xmDocuments.id),
    createdAt: tz().notNull().defaultNow(),
    updatedAt: tz(),
  },
  (t) => [
    uniqueIndex('xm_documents_company_nsu_uq')
      .on(t.companyId, t.nsu)
      .where(sql`nsu is not null`),
    uniqueIndex('xm_documents_company_sha256_uq').on(t.companyId, t.sha256),
    index('xm_documents_company_ch_nfe_idx').on(t.companyId, t.chNfe),
    index('xm_documents_company_dh_emi_idx').on(t.companyId, t.dhEmi),
    index('xm_documents_company_cnpj_emit_idx').on(t.companyId, t.cnpjEmit),
    index('xm_documents_company_doc_type_idx').on(t.companyId, t.docType),
    index('xm_documents_company_c_sit_nfe_idx').on(t.companyId, t.cSitNfe),
    index('xm_documents_tenant_created_idx').on(t.tenantId, t.createdAt),
  ],
);

export const xmRecoveryQueue = pgTable(
  'xm_recovery_queue',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    nsu: nsuCol().notNull(),
    status: text()
      .$type<'PENDING' | 'RECOVERED' | 'NOT_FOUND_DISCARDED' | 'FAILED'>()
      .notNull()
      .default('PENDING'),
    retryCount: integer().notNull().default(0),
    nextAttemptAt: tz().notNull(),
    lastCStat: text(),
    lastXMotivo: text(),
    documentId: uuid().references(() => xmDocuments.id),
    createdAt: tz().notNull().defaultNow(),
    updatedAt: tz(),
  },
  (t) => [
    uniqueIndex('xm_recovery_queue_company_nsu_uq').on(t.companyId, t.nsu),
    index('xm_recovery_queue_company_status_nsu_idx').on(t.companyId, t.status, t.nsu),
  ],
);

export const xmManifestations = pgTable(
  'xm_manifestations',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    documentId: uuid().references(() => xmDocuments.id),
    chNfe: char({ length: 44 }).notNull(),
    tpEvento: text().notNull().default('210210'),
    nSeqEvento: smallint().notNull().default(1),
    status: text()
      .$type<'PENDING' | 'SENT' | 'REGISTERED' | 'DUPLICATE' | 'REJECTED' | 'FAILED'>()
      .notNull()
      .default('PENDING'),
    cStat: text(),
    xMotivo: text(),
    protocol: text(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: tz().notNull(),
    signedXmlStorageKey: text(),
    createdAt: tz().notNull().defaultNow(),
    updatedAt: tz(),
  },
  (t) => [
    uniqueIndex('xm_manifestations_company_ch_tp_uq').on(t.companyId, t.chNfe, t.tpEvento),
    index('xm_manifestations_status_next_idx').on(t.status, t.nextAttemptAt),
  ],
);
