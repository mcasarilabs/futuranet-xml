import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CompaniesPage } from './CompaniesPage';
import { renderWithProviders } from '../../test/render';
import { apiError } from '../../test/mock-api';
import { COMPANY_MATRIZ, makeCertificate } from '../../test/fixtures';
import type { CompanyRegistryData } from '../api/types';

const REGISTRY: CompanyRegistryData = {
  cnpj: '98765432000198',
  legalName: 'Distribuidora Nova Ltda',
  tradeName: 'Nova',
  registrationStatus: 'ATIVA',
  registrationStatusDate: '2005-11-03',
  openedAt: '2005-11-03',
  legalNature: '206-2 - Sociedade Empresária Limitada',
  companySize: 'DEMAIS',
  shareCapital: '100000.00',
  isHeadOffice: true,
  simplesOptant: false,
  meiOptant: false,
  mainCnae: { code: '4651601', description: 'Comércio atacadista de equipamentos de informática' },
  secondaryCnaes: [],
  address: {
    street: 'Av. Paulista',
    number: '1000',
    complement: null,
    district: 'Bela Vista',
    city: 'São Paulo',
    uf: 'SP',
    zipCode: '01310100',
  },
  phone: null,
  email: null,
  partners: [],
};
const certificates = [
  makeCertificate(),
  makeCertificate({
    id: 'cert-2',
    cnpjBase: '98765432',
    commonName: 'DISTRIBUIDORA NOVA LTDA:98765432000198',
    validTo: '2027-06-01T15:00:00.000Z',
    companiesCount: 0,
  }),
  makeCertificate({
    id: 'cert-3',
    holderType: 'PF',
    cnpjBase: null,
    cpf: '12345678909',
    commonName: 'JOAO DA SILVA:12345678909',
    companiesCount: 0,
  }),
];
const renderPage = (extra = {}, auth: 'admin' | 'member' = 'admin') =>
  renderWithProviders(<CompaniesPage />, {
    auth,
    api: {
      'GET /api/certificates': { items: certificates },
      'POST /api/companies/lookup': REGISTRY,
      'POST /api/companies': COMPANY_MATRIZ,
      ...extra,
    },
  });

describe('CompaniesPage', () => {
  it('lists the tenant companies', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Empresas' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Empresas cadastradas' });
    await waitFor(() => expect(within(table).getByText('12.345.678/0001-95')).toBeInTheDocument());
    for (const text of ['Empresa Exemplo Ltda', 'Matriz', 'Filial', 'Ativa']) {
      expect(within(table).getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(within(table).getAllByText('Homologação')).toHaveLength(2);
  });
  it('rejects an invalid CNPJ before calling the Receita lookup', async () => {
    const { user, api } = renderPage();
    await user.type(await screen.findByLabelText('CNPJ'), '12345678000190');
    await user.click(screen.getByRole('button', { name: 'Buscar dados na Receita' }));
    expect(screen.getByLabelText('CNPJ')).toHaveAccessibleDescription('CNPJ inválido.');
    expect(api.callsTo('POST /api/companies/lookup')).toHaveLength(0);
  });
  it('fills the registry fields read-only from the Receita lookup', async () => {
    const { user, api } = renderPage();
    await user.type(await screen.findByLabelText('CNPJ'), '98.765.432/0001-98');
    await user.click(screen.getByRole('button', { name: 'Buscar dados na Receita' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Razão social')).toHaveValue('Distribuidora Nova Ltda'),
    );
    expect(screen.getByLabelText('Razão social')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Situação cadastral')).toHaveValue('ATIVA');
    expect(screen.getByLabelText('Matriz/Filial')).toHaveValue('Matriz');
    expect(screen.getByLabelText('CNAE principal')).toHaveValue(
      '4651601 - Comércio atacadista de equipamentos de informática',
    );
    expect(api.callsTo('POST /api/companies/lookup')[0]?.body).toEqual({ cnpj: '98765432000198' });
  });
  it('allows manual entry when the Receita lookup is unavailable', async () => {
    const { user } = renderPage({
      'POST /api/companies/lookup': apiError(
        503,
        'REGISTRY_UNAVAILABLE',
        'Serviço da Receita Federal indisponível no momento.',
      ),
    });
    await user.type(await screen.findByLabelText('CNPJ'), '98765432000198');
    await user.click(screen.getByRole('button', { name: 'Buscar dados na Receita' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Serviço da Receita Federal indisponível no momento.',
    );
    expect(screen.getByText('Preencha razão social e UF manualmente.')).toBeInTheDocument();
    expect(screen.getByLabelText('Razão social')).not.toHaveAttribute('readonly');
  });
  it('creates the company with environment, certificate and last NSU', async () => {
    const { user, api } = renderPage();
    await user.type(await screen.findByLabelText('CNPJ'), '98765432000198');
    await user.click(screen.getByRole('button', { name: 'Buscar dados na Receita' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Razão social')).toHaveValue('Distribuidora Nova Ltda'),
    );
    const certSelect = screen.getByLabelText('Certificado A1');
    expect(
      within(certSelect)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Selecione o certificado',
      'DISTRIBUIDORA NOVA LTDA:98765432000198 — vence em 01/06/2027',
    ]);
    await user.selectOptions(certSelect, 'cert-2');
    await user.selectOptions(screen.getByLabelText('Ambiente'), 'Homologação');
    await user.type(screen.getByLabelText('Último NSU já recebido'), '41250');
    await user.click(screen.getByRole('button', { name: 'Salvar empresa' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Empresa cadastrada.');
    expect(api.callsTo('POST /api/companies')[0]?.body).toEqual({
      cnpj: '98765432000198',
      environment: 2,
      certificateId: 'cert-2',
      initialUltNsu: 41250,
      legalName: 'Distribuidora Nova Ltda',
      tradeName: 'Nova',
      uf: 'SP',
    });
  });
  it('validates the last NSU', async () => {
    const { user, api } = renderPage();
    await user.type(await screen.findByLabelText('Último NSU já recebido'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Salvar empresa' }));
    expect(screen.getByLabelText('Último NSU já recebido')).toHaveAccessibleDescription(
      'Informe apenas números (até 15 dígitos).',
    );
    expect(api.callsTo('POST /api/companies')).toHaveLength(0);
  });
  it('hides the form from members', async () => {
    renderPage({}, 'member');
    expect(await screen.findByRole('table', { name: 'Empresas cadastradas' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Nova empresa' })).toBeNull();
  });
});
