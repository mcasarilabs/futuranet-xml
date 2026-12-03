import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type { Clock } from '../clock.js';
import type { Database } from '../db/client.js';
import type { EventBus } from '../events/event-bus.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import { cnpjBase, isValidCnpj, normalizeCnpj } from '../ids/cnpj.js';
import { isUf } from '../ids/uf.js';
import type { CompanyRegistryData, CompanyRegistryProvider } from './cnpj-registry.js';
import { certificates, companies, companyRegistrySnapshots } from './tables.js';

export interface CompanyInput {
  cnpj: string;
  legalName: string;
  uf: string;
  environment: 1 | 2;
  certificateId: string;
  tradeName?: string | null;
  initialUltNsu?: number;
  stateRegistration?: string | null;
  registrationStatus?: string | null;
  registrationStatusDate?: string | null;
  openedAt?: string | null;
  legalNature?: string | null;
  companySize?: string | null;
  shareCapital?: string | null;
  simplesOptant?: boolean | null;
  meiOptant?: boolean | null;
  isHeadOffice?: boolean;
  mainCnae?: string | null;
  addressLine?: string | null;
  city?: string | null;
  zipCode?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface CompanyView extends Required<Omit<CompanyInput, 'initialUltNsu'>> {
  id: string;
  initialUltNsu: number;
  active: boolean;
  isHeadOffice: boolean;
  registryFetchedAt: string | null;
  createdAt: string;
}

export interface CompanyServiceDeps {
  db: Database;
  clock: Clock;
  eventBus: EventBus;
  registry: CompanyRegistryProvider;
}

type CompanyRow = typeof companies.$inferSelect;

export function toCompanyView(row: CompanyRow, registryFetchedAt: Date | null): CompanyView {
  return {
    id: row.id,
    cnpj: row.cnpj,
    legalName: row.legalName,
    uf: row.uf,
    environment: row.environment,
    certificateId: row.certificateId ?? '',
    tradeName: row.tradeName,
    initialUltNsu: row.initialUltNsu,
    stateRegistration: row.stateRegistration,
    registrationStatus: row.registrationStatus,
    registrationStatusDate: row.registrationStatusDate,
    openedAt: row.openedAt,
    legalNature: row.legalNature,
    companySize: row.companySize,
    shareCapital: row.shareCapital,
    simplesOptant: row.simplesOptant,
    meiOptant: row.meiOptant,
    isHeadOffice: row.isHeadOffice ?? row.cnpj.slice(8, 12) === '0001',
    mainCnae: row.mainCnae,
    addressLine: row.addressLine,
    city: row.city,
    zipCode: row.zipCode,
    phone: row.phone,
    email: row.email,
    active: row.active,
    registryFetchedAt: registryFetchedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function registryToCompanyColumns(
  d: CompanyRegistryData,
): Partial<typeof companies.$inferInsert> {
  const addressLine = [d.address.street, d.address.number, d.address.complement, d.address.district]
    .filter(Boolean)
    .join(', ');
  return {
    legalName: d.legalName,
    tradeName: d.tradeName,
    registrationStatus: d.registrationStatus,
    registrationStatusDate: d.registrationStatusDate,
    openedAt: d.openedAt,
    legalNature: d.legalNature,
    companySize: d.companySize,
    shareCapital: d.shareCapital,
    simplesOptant: d.simplesOptant,
    meiOptant: d.meiOptant,
    phone: d.phone,
    email: d.email,
    isHeadOffice: d.isHeadOffice ?? d.cnpj.slice(8, 12) === '0001',
    mainCnae: d.mainCnae ? `${d.mainCnae.code} - ${d.mainCnae.description}` : null,
    addressLine: addressLine === '' ? null : addressLine,
    city: d.address.city,
    uf: d.address.uf ?? undefined,
    zipCode: d.address.zipCode,
  };
}

export async function getCompanyForTenant(
  db: Database,
  tenantId: string,
  companyId: string,
): Promise<CompanyRow> {
  const [row] = await db
    .select()
    .from(companies)
    .where(and(eq(companies.tenantId, tenantId), eq(companies.id, companyId)))
    .limit(1);
  if (!row) throw new AppError('NOT_FOUND', msg('companies.notFound'), 404);
  return row;
}

export const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
};

export class CompanyService {
  protected readonly db: Database;
  protected readonly clock: Clock;
  protected readonly eventBus: EventBus;
  protected readonly registry: CompanyRegistryProvider;

  constructor(deps: CompanyServiceDeps) {
    this.db = deps.db;
    this.clock = deps.clock;
    this.eventBus = deps.eventBus;
    this.registry = deps.registry;
  }

  protected async latestFetchedAt(tenantId: string, companyId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ fetchedAt: companyRegistrySnapshots.fetchedAt })
      .from(companyRegistrySnapshots)
      .where(
        and(
          eq(companyRegistrySnapshots.tenantId, tenantId),
          eq(companyRegistrySnapshots.companyId, companyId),
        ),
      )
      .orderBy(desc(companyRegistrySnapshots.fetchedAt))
      .limit(1);
    return row?.fetchedAt ?? null;
  }

  protected assertUf(uf: string): void {
    if (!isUf(uf)) throw new AppError('VALIDATION_FAILED', msg('companies.invalidUf'), 400);
  }

  protected assertInitialNsu(value: number): void {
    if (!Number.isInteger(value) || value < 0) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidInitialNsu'), 400);
    }
  }

  protected async assertCertificate(
    tenantId: string,
    cnpj: string,
    certificateId: string,
  ): Promise<void> {
    const [cert] = await this.db
      .select()
      .from(certificates)
      .where(and(eq(certificates.tenantId, tenantId), eq(certificates.id, certificateId)))
      .limit(1);
    if (!cert) throw new AppError('NOT_FOUND', msg('certificates.notFound'), 404);
    if (cert.holderType === 'PF') {
      throw new AppError('CERTIFICATE_MISMATCH', msg('certificates.pfNotSupported'), 422);
    }
    if (cert.cnpjBase !== cnpjBase(cnpj)) {
      throw new AppError('CERTIFICATE_MISMATCH', msg('certificates.mismatch'), 422);
    }
  }

  protected async findRow(tenantId: string, id: string): Promise<CompanyRow> {
    const [row] = await this.db
      .select()
      .from(companies)
      .where(and(eq(companies.tenantId, tenantId), eq(companies.id, id)))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND', msg('companies.notFound'), 404);
    return row;
  }

  async list(tenantId: string): Promise<CompanyView[]> {
    const rows = await this.db
      .select()
      .from(companies)
      .where(eq(companies.tenantId, tenantId))
      .orderBy(
        sql`coalesce(${companies.isHeadOffice}, substring(${companies.cnpj} from 9 for 4) = '0001') desc`,
        asc(companies.legalName),
      );
    const views: CompanyView[] = [];
    for (const row of rows) {
      views.push(toCompanyView(row, await this.latestFetchedAt(tenantId, row.id)));
    }
    return views;
  }

  async get(tenantId: string, id: string): Promise<CompanyView> {
    const row = await this.findRow(tenantId, id);
    return toCompanyView(row, await this.latestFetchedAt(tenantId, id));
  }

  async update(
    tenantId: string,
    id: string,
    patch: Partial<Omit<CompanyInput, 'cnpj' | 'environment'>> & { active?: boolean },
  ): Promise<CompanyView> {
    const existing = await this.findRow(tenantId, id);
    if (patch.uf !== undefined) this.assertUf(patch.uf);
    if (patch.initialUltNsu !== undefined) this.assertInitialNsu(patch.initialUltNsu);
    if (patch.certificateId !== undefined) {
      await this.assertCertificate(tenantId, existing.cnpj, patch.certificateId);
    }
    const values: Partial<typeof companies.$inferInsert> = { updatedAt: this.clock.now() };
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) (values as Record<string, unknown>)[key] = value;
    }
    const [row] = await this.db
      .update(companies)
      .set(values)
      .where(and(eq(companies.tenantId, tenantId), eq(companies.id, id)))
      .returning();
    await this.eventBus.publish({ type: 'company.changed', tenantId, companyId: id });
    return toCompanyView(row!, await this.latestFetchedAt(tenantId, id));
  }

  async create(tenantId: string, input: CompanyInput): Promise<CompanyView> {
    if (!isValidCnpj(input.cnpj)) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidCnpj'), 400);
    }
    const cnpj = normalizeCnpj(input.cnpj);
    this.assertUf(input.uf);
    const initialUltNsu = input.initialUltNsu ?? 0;
    this.assertInitialNsu(initialUltNsu);
    await this.assertCertificate(tenantId, cnpj, input.certificateId);
    try {
      const { certificateId, ...rest } = input;
      const [row] = await this.db
        .insert(companies)
        .values({
          ...rest,
          tenantId,
          cnpj,
          uf: input.uf,
          initialUltNsu,
          certificateId,
          isHeadOffice: input.isHeadOffice ?? cnpj.slice(8, 12) === '0001',
        })
        .returning();
      await this.eventBus.publish({ type: 'company.changed', tenantId, companyId: row!.id });
      return toCompanyView(row!, null);
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError('CONFLICT', msg('companies.duplicate'), 409);
      throw error;
    }
  }

  async lookupRegistry(tenantId: string, cnpj: string): Promise<CompanyRegistryData> {
    if (!isValidCnpj(cnpj)) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidCnpj'), 400);
    }
    const digits = normalizeCnpj(cnpj);
    const since = new Date(this.clock.now().getTime() - 24 * 3_600_000);
    const [cached] = await this.db
      .select({ payload: companyRegistrySnapshots.payload })
      .from(companyRegistrySnapshots)
      .innerJoin(companies, eq(companies.id, companyRegistrySnapshots.companyId))
      .where(
        and(
          eq(companies.tenantId, tenantId),
          eq(companies.cnpj, digits),
          gt(companyRegistrySnapshots.fetchedAt, since),
        ),
      )
      .orderBy(desc(companyRegistrySnapshots.fetchedAt))
      .limit(1);
    if (cached) return cached.payload as CompanyRegistryData;
    return this.registry.lookup(digits);
  }

  async refreshRegistry(tenantId: string, id: string): Promise<CompanyView> {
    const company = await this.get(tenantId, id);
    const data = await this.registry.lookup(company.cnpj);
    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      await tx.insert(companyRegistrySnapshots).values({
        tenantId,
        companyId: id,
        provider: this.registry.name,
        fetchedAt: now,
        payload: data,
      });
      await tx
        .update(companies)
        .set({ ...registryToCompanyColumns(data), updatedAt: now })
        .where(and(eq(companies.tenantId, tenantId), eq(companies.id, id)));
    });
    await this.eventBus.publish({ type: 'company.changed', tenantId, companyId: id });
    return this.get(tenantId, id);
  }
}
