import type {
  CompanyRegistryData,
  CompanyRegistryProvider,
} from '../../src/shared/companies/cnpj-registry.js';

export const BRASILAPI_SAMPLE: Record<string, unknown> = {
  cnpj: '12345678000195',
  razao_social: 'ACME COMERCIO DE ALIMENTOS LTDA',
  nome_fantasia: 'ACME ALIMENTOS',
  situacao_cadastral: 2,
  descricao_situacao_cadastral: 'ATIVA',
  data_situacao_cadastral: '2005-11-03',
  data_inicio_atividade: '1999-04-12',
  natureza_juridica: 'Sociedade Empresária Limitada',
  porte: 'DEMAIS',
  capital_social: 150000.5,
  identificador_matriz_filial: 1,
  descricao_identificador_matriz_filial: 'MATRIZ',
  opcao_pelo_simples: false,
  opcao_pelo_mei: null,
  cnae_fiscal: 4639701,
  cnae_fiscal_descricao: 'Comércio atacadista de produtos alimentícios em geral',
  cnaes_secundarios: [
    {
      codigo: 4637199,
      descricao:
        'Comércio atacadista especializado em outros produtos alimentícios não especificados anteriormente',
    },
    { codigo: 0, descricao: '' },
  ],
  descricao_tipo_de_logradouro: 'RUA',
  logradouro: 'DAS FLORES',
  numero: '100',
  complemento: 'SALA 2',
  bairro: 'CENTRO',
  municipio: 'SAO PAULO',
  uf: 'SP',
  cep: '01001000',
  ddd_telefone_1: '1133334444',
  ddd_telefone_2: '',
  email: 'contato@acme.com.br',
  qsa: [
    {
      nome_socio: 'MARIA DA SILVA',
      qualificacao_socio: 'Sócio-Administrador',
      cnpj_cpf_do_socio: '***123456**',
    },
  ],
};

export const REGISTRY_SAMPLE: CompanyRegistryData = {
  cnpj: '12345678000195',
  legalName: 'ACME COMERCIO DE ALIMENTOS LTDA',
  tradeName: 'ACME ALIMENTOS',
  registrationStatus: 'ATIVA',
  registrationStatusDate: '2005-11-03',
  openedAt: '1999-04-12',
  legalNature: 'Sociedade Empresária Limitada',
  companySize: 'DEMAIS',
  shareCapital: '150000.50',
  isHeadOffice: true,
  simplesOptant: false,
  meiOptant: null,
  mainCnae: {
    code: '4639701',
    description: 'Comércio atacadista de produtos alimentícios em geral',
  },
  secondaryCnaes: [
    {
      code: '4637199',
      description:
        'Comércio atacadista especializado em outros produtos alimentícios não especificados anteriormente',
    },
  ],
  address: {
    street: 'RUA DAS FLORES',
    number: '100',
    complement: 'SALA 2',
    district: 'CENTRO',
    city: 'SAO PAULO',
    uf: 'SP',
    zipCode: '01001000',
  },
  phone: '1133334444',
  email: 'contato@acme.com.br',
  partners: [{ name: 'MARIA DA SILVA', role: 'Sócio-Administrador' }],
};

export class FakeRegistryProvider implements CompanyRegistryProvider {
  readonly name = 'brasilapi' as const;
  calls: string[] = [];
  result: CompanyRegistryData = REGISTRY_SAMPLE;
  error: Error | null = null;
  async lookup(cnpj: string): Promise<CompanyRegistryData> {
    this.calls.push(cnpj);
    if (this.error) throw this.error;
    return { ...this.result, cnpj };
  }
}
