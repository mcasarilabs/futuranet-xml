/**
 * Aggregated Drizzle schema of the SHARED tables (used by the db client and drizzle-kit).
 * Module tables live in modules/<name>/infra/tables.ts and are read by drizzle-kit through its
 * `schema` globs (shared/ must never import modules/, CLAUDE.md §2.2). Re-exports only.
 */
export { certificates, companies, companyRegistrySnapshots } from '../companies/tables.js';
export { notifications } from './tables/notifications.js';
export { sessions } from './tables/sessions.js';
export { tenantSettings } from './tables/tenant-settings.js';
export { tenants } from './tables/tenants.js';
export { users } from './tables/users.js';
