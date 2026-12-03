import { and, desc, eq } from 'drizzle-orm';
import type { Clock } from '../clock.js';
import type { Database } from '../db/client.js';
import type { EventBus } from '../events/event-bus.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import { cnpjBase, isValidCnpj, normalizeCnpj } from '../ids/cnpj.js';
import { isUf } from '../ids/uf.js';
import type { CompanyRegistryProvider } from './cnpj-registry.js';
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

  async create(tenantId: string, input: CompanyInput): Promise<CompanyView> {
    if (!isValidCnpj(input.cnpj)) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidCnpj'), 400);
    }
    const cnpj = normalizeCnpj(input.cnpj);
    if (!isUf(input.uf)) throw new AppError('VALIDATION_FAILED', msg('companies.invalidUf'), 400);
    const initialUltNsu = input.initialUltNsu ?? 0;
    if (!Number.isInteger(initialUltNsu) || initialUltNsu < 0) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidInitialNsu'), 400);
    }
    const [cert] = await this.db
      .select()
      .from(certificates)
      .where(and(eq(certificates.tenantId, tenantId), eq(certificates.id, input.certificateId)))
      .limit(1);
    if (!cert) throw new AppError('NOT_FOUND', msg('certificates.notFound'), 404);
    if (cert.holderType === 'PF') {
      throw new AppError('CERTIFICATE_MISMATCH', msg('certificates.pfNotSupported'), 422);
    }
    if (cert.cnpjBase !== cnpjBase(cnpj)) {
      throw new AppError('CERTIFICATE_MISMATCH', msg('certificates.mismatch'), 422);
    }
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
}
