import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SefazLogPage } from './SefazLogPage';
import { xmlManagerRoutes } from '../routes';
import { XM_PATHS } from '../paths';
import { renderWithProviders } from '../../../test/render';
import { makeSefazRequest, NOW, paged } from '../../../test/fixtures';

const LOG = 'GET /api/xml-manager/sefaz-requests';
const transportError = makeSefazRequest({
  id: 'q-2',
  status: 'TRANSPORT_ERROR',
  cStat: null,
  xMotivo: null,
  docCount: null,
  latencyMs: 60000,
  errorMessage: 'Tempo limite excedido (60 s)',
});
const renderPage = (items = [makeSefazRequest()]) =>
  renderWithProviders(<SefazLogPage />, {
    selectedCompanyId: 'c-matriz',
    api: { [LOG]: paged(items) },
  });
type Api = ReturnType<typeof renderPage>['api'];
const lastQuery = (api: Api) => Object.fromEntries(api.callsTo(LOG).at(-1)?.query ?? []);

describe('SefazLogPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('loads the requests of the selected company and period', async () => {
    const { api } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Log SEFAZ' })).toBeInTheDocument();
    await screen.findByText('Nenhum documento localizado');
    expect(lastQuery(api)).toEqual({
      companyId: 'c-matriz',
      from: '2026-11-01',
      to: '2026-11-30',
      page: '1',
    });
  });
  it('renders one row per request with pt-BR labels', async () => {
    renderPage();
    await screen.findByText('Nenhum documento localizado');
    for (const text of [
      '29/11/2026 11:42',
      '12.345.678/0001-95',
      'Distribuição (distNSU)',
      'Agendador',
      '000000000000042',
      '137',
      '0',
      '312 ms',
    ]) {
      expect(screen.getByRole('cell', { name: text })).toBeInTheDocument();
    }
  });
  it('filters by query type and cStat', async () => {
    const { user, api } = renderPage();
    await screen.findByText('Nenhum documento localizado');
    await user.selectOptions(
      screen.getByLabelText('Tipo de consulta'),
      'Consulta por chave (consChNFe)',
    );
    await user.type(screen.getByLabelText('cStat'), '656');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({ queryType: 'CONS_CH_NFE', cStat: '656', page: '1' }),
    );
  });
  it('shows transport errors', async () => {
    renderPage([transportError]);
    expect(await screen.findByText('Erro de transporte')).toHaveClass('bg-status-danger-bg');
    expect(screen.getByRole('cell', { name: 'Tempo limite excedido (60 s)' })).toBeInTheDocument();
  });
  it('validates the cStat filter', async () => {
    const { user, api } = renderPage();
    await screen.findByText('Nenhum documento localizado');
    const before = api.callsTo(LOG).length;
    await user.type(screen.getByLabelText('cStat'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    expect(screen.getByLabelText('cStat')).toHaveAccessibleDescription(
      'Informe um cStat de 3 dígitos.',
    );
    expect(api.callsTo(LOG)).toHaveLength(before);
  });
  it('is registered at /xml-manager/sefaz-log', () => {
    expect(xmlManagerRoutes.map((r) => r.path)).toContain(XM_PATHS.sefazLog);
  });
});
