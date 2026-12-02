import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  customType,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from '../db/tables/tenants.js';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const certificates = pgTable(
  'certificates',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    holderType: text().$type<'PJ' | 'PF'>().notNull(),
    cnpjBase: char({ length: 8 }),
    cpf: char({ length: 11 }),
    commonName: text().notNull(),
    serialNumber: text().notNull(),
    fingerprintSha256: char({ length: 64 }).notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull(),
    validTo: timestamp({ withTimezone: true }).notNull(),
    pfxEncrypted: bytea().notNull(),
    passwordEncrypted: bytea().notNull(),
    keyVersion: smallint().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('certificates_tenant_fingerprint_uq').on(t.tenantId, t.fingerprintSha256)],
);

export const companies = pgTable(
  'companies',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    cnpj: char({ length: 14 }).notNull(),
    legalName: text().notNull(),
    tradeName: text(),
    registrationStatus: text(),
    registrationStatusDate: date({ mode: 'string' }),
    openedAt: date({ mode: 'string' }),
    legalNature: text(),
    companySize: text(),
    simplesOptant: boolean(),
    meiOptant: boolean(),
    shareCapital: numeric({ precision: 18, scale: 2 }),
    isHeadOffice: boolean(),
    mainCnae: text(),
    addressLine: text(),
    city: text(),
    uf: char({ length: 2 }).notNull(),
    zipCode: text(),
    phone: text(),
    email: text(),
    stateRegistration: text(),
    environment: smallint().$type<1 | 2>().notNull(),
    certificateId: uuid().references(() => certificates.id),
    initialUltNsu: bigint({ mode: 'number' }).notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('companies_cnpj_environment_uq').on(t.cnpj, t.environment),
    index('companies_tenant_idx').on(t.tenantId),
    check('companies_environment_chk', sql`environment in (1, 2)`),
  ],
);

export const companyRegistrySnapshots = pgTable(
  'company_registry_snapshots',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    provider: text().notNull(),
    fetchedAt: timestamp({ withTimezone: true }).notNull(),
    payload: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('company_registry_snapshots_company_fetched_idx').on(t.companyId, t.fetchedAt)],
);
