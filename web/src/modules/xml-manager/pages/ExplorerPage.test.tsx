import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExplorerPage } from './ExplorerPage';
import { xmlManagerRoutes } from '../routes';
import { XM_PATHS } from '../paths';
import { renderWithProviders } from '../../../test/render';
import {
  makeDocument,
  NOW,
  OTHER_ACCESS_KEY,
  paged,
  VALID_ACCESS_KEY,
} from '../../../test/fixtures';

const DOCS = 'GET /api/xml-manager/documents';
const docs = [
  makeDocument(),
  makeDocument({
    id: 'doc-2',
    docType: 'RES_NFE',
    chNFe: OTHER_ACCESS_KEY,
    cienciaStatus: null,
    emitName: 'Indústria Alfa Paulista',
  }),
];
const renderPage = (route = '/xml-manager/explorer', response: unknown = paged(docs)) =>
  renderWithProviders(<ExplorerPage />, {
    route,
    selectedCompanyId: 'c-matriz',
    api: { [DOCS]: response },
  });
type Api = ReturnType<typeof renderPage>['api'];
const lastQuery = (api: Api) => Object.fromEntries(api.callsTo(DOCS).at(-1)?.query ?? []);

describe('ExplorerPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('loads the documents of the selected company and period', async () => {
    const { api } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Explorador de XML' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('2 documentos')).toBeInTheDocument();
    expect(lastQuery(api)).toEqual({
      companyId: 'c-matriz',
      from: '2026-11-01',
      to: '2026-11-30',
      page: '1',
      pageSize: '25',
    });
    expect(screen.getByRole('table', { name: 'Documentos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'NF-e nº 000.482.908' })).toBeInTheDocument();
  });
  it('applies type, situation and emitter filters', async () => {
    const { user, api } = renderPage();
    await screen.findByText('2 documentos');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'Eventos');
    await user.selectOptions(screen.getByLabelText('Situação'), 'Cancelada');
    await user.type(screen.getByLabelText('Emitente (CNPJ ou nome)'), 'Distribuidora');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({
        docType: 'RES_EVENTO,PROC_EVENTO',
        cSitNFe: '3',
        emitter: 'Distribuidora',
        page: '1',
      }),
    );
  });
  it('pre-fills the filter from the global search', async () => {
    const first = renderPage(`/xml-manager/explorer?q=${VALID_ACCESS_KEY}`);
    expect(await screen.findByLabelText('Chave de acesso')).toHaveValue(VALID_ACCESS_KEY);
    await waitFor(() => expect(lastQuery(first.api)).toMatchObject({ chNFe: VALID_ACCESS_KEY }));
    first.unmount();
    const second = renderPage('/xml-manager/explorer?q=Distribuidora');
    await waitFor(() => expect(lastQuery(second.api)).toMatchObject({ emitter: 'Distribuidora' }));
  });
  it('paginates', async () => {
    const { user, api } = renderPage('/xml-manager/explorer', paged(docs, { total: 60 }));
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Próxima' }));
    await waitFor(() => expect(lastQuery(api)).toMatchObject({ page: '2' }));
  });
  it('shows an empty message', async () => {
    renderPage('/xml-manager/explorer', paged([]));
    expect(
      await screen.findByText('Nenhum documento encontrado para os filtros informados.'),
    ).toBeInTheDocument();
  });
  it('is registered at /xml-manager/explorer', () => {
    expect(xmlManagerRoutes.map((r) => r.path)).toContain(XM_PATHS.explorer);
  });
});
