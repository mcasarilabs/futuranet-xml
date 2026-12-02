import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid().references(() => tenants.id),
    kind: text().$type<'PLATFORM' | 'CUSTOMER'>().notNull(),
    email: text().notNull().unique(),
    passwordHash: text().notNull(),
    name: text().notNull(),
    role: text().$type<'admin' | 'member'>().notNull().default('member'),
    disabledAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('users_tenant_idx').on(t.tenantId),
    check(
      'users_kind_tenant_chk',
      sql`(kind = 'PLATFORM' and tenant_id is null) or (kind = 'CUSTOMER' and tenant_id is not null)`,
    ),
  ],
);
