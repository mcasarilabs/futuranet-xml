import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LatestDocumentsTable } from './LatestDocumentsTable';
import { renderWithProviders } from '../../../test/render';
import { makeDocument, OTHER_ACCESS_KEY } from '../../../test/fixtures';

const pending = makeDocument({
  id: 'doc-2',
  docType: 'RES_NFE',
  chNFe: OTHER_ACCESS_KEY,
  cienciaStatus: null,
  emitName: 'Indústria Alfa Paulista',
  vNf: '112450.00',
  createdAt: '2026-11-29T13:55:00.000Z',
});

describe('LatestDocumentsTable', () => {
  it('renders the latest documents with pt-BR formatting', async () => {
    renderWithProviders(<LatestDocumentsTable documents={[makeDocument()]} />);
    const table = await screen.findByRole('table', { name: 'Últimos XMLs Capturados' });
    for (const header of ['Documento', 'Emitente', 'Valor', 'Status SEFAZ', 'Data/Hora', 'Ações']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    for (const text of [
      'NF-e nº 000.482.910',
      'Distribuidora Sul Ltda',
      'R$ 48.320,00',
      'Autorizada',
      '29/11/2026 11:38',
    ]) {
      expect(within(table).getByText(text)).toBeInTheDocument();
    }
  });
  it('links the XML download', async () => {
    renderWithProviders(<LatestDocumentsTable documents={[makeDocument()]} />);
    expect(
      await screen.findByRole('link', { name: 'Baixar XML de NF-e nº 000.482.910' }),
    ).toHaveAttribute('href', '/api/xml-manager/documents/doc-1/xml');
  });
  it('requests ciência only for pending summaries', async () => {
    const { user, api } = renderWithProviders(
      <LatestDocumentsTable documents={[makeDocument(), pending]} />,
      { api: { 'POST /api/xml-manager/documents/:id/ciencia': { status: 'ENQUEUED' } } },
    );
    expect(await screen.findByText('Aguardando ciência')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dar ciência em NF-e nº 000.482.910' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Dar ciência em NF-e nº 000.482.908' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ciência solicitada. Será enviada à SEFAZ em instantes.',
    );
    expect(api.callsTo('POST /api/xml-manager/documents/:id/ciencia')[0]?.params).toEqual({
      id: 'doc-2',
    });
  });
  it('links "Ver todos" to the explorer', async () => {
    renderWithProviders(<LatestDocumentsTable documents={[]} />);
    expect(await screen.findByRole('link', { name: 'Ver todos' })).toHaveAttribute(
      'href',
      '/xml-manager/explorer',
    );
  });
  it('shows an empty message', async () => {
    renderWithProviders(<LatestDocumentsTable documents={[]} />);
    expect(await screen.findByText('Nenhum XML capturado no período.')).toBeInTheDocument();
  });
});
