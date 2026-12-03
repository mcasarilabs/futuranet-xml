import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import { isValidCnpj, normalizeCnpj } from '../ids/cnpj.js';
import type { CompanyRegistryData, CompanyRegistryProvider } from './cnpj-registry.js';

export const BRASILAPI_CNPJ_URL = 'https://brasilapi.com.br/api/cnpj/v1';

type Json = Record<string, unknown>;

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const digits = (v: unknown): string | null => {
  const s = str(v)?.replace(/\D/g, '');
  return s ? s : null;
};
const cnae = (
  code: unknown,
  description: unknown,
): { code: string; description: string } | null => {
  const n = typeof code === 'number' ? code : Number(code);
  if (!Number.isFinite(n) || n === 0) return null;
  return { code: String(n).padStart(7, '0'), description: str(description) ?? '' };
};

export function mapBrasilApi(json: Json): CompanyRegistryData {
  const street = [str(json.descricao_tipo_de_logradouro), str(json.logradouro)]
    .filter((p): p is string => p !== null)
    .join(' ');
  const capital = json.capital_social;
  const matriz = json.identificador_matriz_filial;
  const secondary = Array.isArray(json.cnaes_secundarios) ? (json.cnaes_secundarios as Json[]) : [];
  const partners = Array.isArray(json.qsa) ? (json.qsa as Json[]) : [];
  return {
    cnpj: digits(json.cnpj) ?? '',
    legalName: str(json.razao_social) ?? '',
    tradeName: str(json.nome_fantasia),
    registrationStatus: str(json.descricao_situacao_cadastral),
    registrationStatusDate: str(json.data_situacao_cadastral),
    openedAt: str(json.data_inicio_atividade),
    legalNature: str(json.natureza_juridica),
    companySize: str(json.porte) ?? str(json.descricao_porte),
    shareCapital: typeof capital === 'number' ? capital.toFixed(2) : null,
    isHeadOffice: matriz === 1 ? true : matriz === 2 ? false : null,
    simplesOptant: bool(json.opcao_pelo_simples),
    meiOptant: bool(json.opcao_pelo_mei),
    mainCnae: cnae(json.cnae_fiscal, json.cnae_fiscal_descricao),
    secondaryCnaes: secondary
      .map((c) => cnae(c.codigo, c.descricao))
      .filter((c): c is { code: string; description: string } => c !== null),
    address: {
      street: street === '' ? null : street,
      number: str(json.numero),
      complement: str(json.complemento),
      district: str(json.bairro),
      city: str(json.municipio),
      uf: str(json.uf),
      zipCode: digits(json.cep),
    },
    phone: str(json.ddd_telefone_1),
    email: str(json.email),
    partners: partners.map((p) => ({
      name: str(p.nome_socio) ?? '',
      role: str(p.qualificacao_socio) ?? '',
    })),
  };
}

export class BrasilApiProvider implements CompanyRegistryProvider {
  readonly name = 'brasilapi' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
    this.fetchImpl = opts.fetch ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 10_000;
  }

  async lookup(cnpj: string): Promise<CompanyRegistryData> {
    if (!isValidCnpj(cnpj)) {
      throw new AppError('VALIDATION_FAILED', msg('companies.invalidCnpj'), 400);
    }
    const unavailable = () =>
      new AppError('REGISTRY_UNAVAILABLE', msg('registry.unavailable'), 503);
    let res: Response;
    try {
      res = await this.fetchImpl(`${BRASILAPI_CNPJ_URL}/${normalizeCnpj(cnpj)}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw unavailable();
    }
    if (res.status === 404) throw new AppError('NOT_FOUND', msg('registry.notFound'), 404);
    if (!res.ok) throw unavailable();
    let json: Json;
    try {
      json = (await res.json()) as Json;
    } catch {
      throw unavailable();
    }
    return mapBrasilApi(json);
  }
}
