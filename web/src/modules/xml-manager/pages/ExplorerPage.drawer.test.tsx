import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExplorerPage } from './ExplorerPage';
import { renderWithProviders } from '../../../test/render';
import type { MockRequest } from '../../../test/mock-api';
import {
  makeDocument,
  makeDocumentDetail,
  NOW,
  OTHER_ACCESS_KEY,
  paged,
} from '../../../test/fixtures';

const pending = {
  id: 'doc-2',
  docType: 'RES_NFE',
  chNFe: OTHER_ACCESS_KEY,
  cienciaStatus: null,
  emitName: 'Indústria Alfa Paulista',
} as const;
const api = {
  'GET /api/xml-manager/documents': paged([makeDocument(), makeDocument(pending)]),
  'GET /api/xml-manager/documents/:id': (req: MockRequest) =>
    req.params.id === 'doc-2' ? makeDocumentDetail(pending) : makeDocumentDetail(),
  'POST /api/xml-manager/documents/:id/ciencia': { status: 'ENQUEUED' },
  'POST /api/xml-manager/documents/export': () => new Response('PK', { status: 200 }),
};
const renderPage = (route = '/xml-manager/explorer') =>
  renderWithProviders(<ExplorerPage />, { route, selectedCompanyId: 'c-matriz', api });
const value = (dialog: HTMLElement, label: string) =>
  within(dialog).getByText(label).nextElementSibling;

describe('ExplorerPage drawer, ciência and export', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the document drawer with structured fields and download', async () => {
    const { user } = renderPage();
    const trigger = await screen.findByRole('button', { name: 'NF-e nº 000.482.910' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'NF-e nº 000.482.910' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(value(dialog, 'Protocolo')).toHaveTextContent('135261100000001'));
    expect(value(dialog, 'Chave de acesso')).toHaveTextContent(
      '3526 1198 7654 3200 0198 5500 1000 4829 1011 2345 6780',
    );
    expect(value(dialog, 'Origem')).toHaveTextContent('Distribuição (distNSU)');
    expect(value(dialog, 'Ciência da Operação')).toHaveTextContent('Registrada');
    expect(within(dialog).getByRole('link', { name: 'Baixar XML' })).toHaveAttribute(
      'href',
      '/api/xml-manager/documents/doc-1/xml',
    );
  });
  it('requests ciência from the drawer of a pending summary', async () => {
    const { user, api: calls } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'NF-e nº 000.482.908' }));
    const dialog = await screen.findByRole('dialog', { name: 'NF-e nº 000.482.908' });
    await user.click(await within(dialog).findByRole('button', { name: 'Dar ciência' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ciência solicitada. Será enviada à SEFAZ em instantes.',
    );
    expect(calls.callsTo('POST /api/xml-manager/documents/:id/ciencia')[0]?.params).toEqual({
      id: 'doc-2',
    });
  });
  it('opens the drawer from ?documentId=', async () => {
    renderPage('/xml-manager/explorer?documentId=doc-1');
    expect(await screen.findByRole('dialog', { name: 'NF-e nº 000.482.910' })).toBeInTheDocument();
  });
  it('exports the selected documents as a ZIP', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:zip'), revokeObjectURL: vi.fn() });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    const { user, api: calls } = renderPage();
    expect(await screen.findByRole('button', { name: 'Exportar ZIP' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar NF-e nº 000.482.910' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar NF-e nº 000.482.908' }));
    await user.click(screen.getByRole('button', { name: 'Exportar ZIP (2)' }));
    await waitFor(() => expect(names).toEqual(['xmls.zip']));
    expect(calls.callsTo('POST /api/xml-manager/documents/export')[0]?.body).toEqual({
      ids: ['doc-1', 'doc-2'],
    });
  });
  it('selects every row of the page at once', async () => {
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('checkbox', { name: 'Selecionar todos desta página' }),
    );
    expect(screen.getByRole('button', { name: 'Exportar ZIP (2)' })).toBeEnabled();
  });
});
