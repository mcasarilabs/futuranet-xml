import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ImportXmlDialog } from './ImportXmlDialog';
import { renderWithProviders } from '../../../test/render';

const IMPORTS = 'POST /api/xml-manager/imports';
// M4-T34 imports ONE file per request, so the dialog uploads sequentially and sums the results
const results = [
  { imported: 7, duplicates: 1, skipped: [] },
  {
    imported: 5,
    duplicates: 2,
    skipped: [
      {
        fileName: 'nota.txt',
        reason: 'UNSUPPORTED_TYPE',
        message: 'Tipo de documento não suportado',
      },
    ],
  },
];
const renderDialog = (selectedCompanyId: string | null = 'c-matriz') => {
  let call = 0;
  return renderWithProviders(<ImportXmlDialog open onClose={vi.fn()} />, {
    selectedCompanyId,
    api: { [IMPORTS]: () => results[call++] ?? results[1] },
  });
};
const xml = new File(['<nfeProc/>'], 'a.xml', { type: 'text/xml' });
const zip = new File(['PK'], 'lote.zip', { type: 'application/zip' });
const FILES = 'Arquivos (.xml ou .zip)';
const COMPANY = 'Matriz • CNPJ 12.345.678/0001-95';

describe('ImportXmlDialog', () => {
  it('opens with the selected company preselected', async () => {
    renderDialog();
    expect(await screen.findByRole('dialog', { name: 'Importar XML' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Empresa')).toHaveDisplayValue(COMPANY));
    expect(
      screen.getByText(
        'Os arquivos são classificados e armazenados sem consultar a SEFAZ. Duplicados são ignorados.',
      ),
    ).toBeInTheDocument();
  });
  it('requires at least one file', async () => {
    const { user, api } = renderDialog();
    await user.click(await screen.findByRole('button', { name: 'Importar' }));
    expect(screen.getByLabelText(FILES)).toHaveAccessibleDescription(
      'Selecione ao menos um arquivo .xml ou .zip.',
    );
    expect(api.callsTo(IMPORTS)).toHaveLength(0);
  });
  it('rejects other file types', async () => {
    renderDialog();
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      await screen.findByLabelText(FILES),
      new File(['%PDF'], 'nota.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Importar' }));
    expect(screen.getByLabelText(FILES)).toHaveAccessibleDescription(
      'Apenas arquivos .xml ou .zip são aceitos.',
    );
  });
  it('uploads the files with the company and shows the summary', async () => {
    const { user, api } = renderDialog();
    await waitFor(() => expect(screen.getByLabelText('Empresa')).toHaveDisplayValue(COMPANY));
    await user.upload(screen.getByLabelText(FILES), [xml, zip]);
    await user.click(screen.getByRole('button', { name: 'Importar' }));
    expect(
      await screen.findByText('Importação concluída: 12 importados, 3 duplicados, 1 ignorados.'),
    ).toBeInTheDocument();
    expect(screen.getByText('nota.txt — Tipo de documento não suportado')).toBeInTheDocument();
    expect(api.callsTo(IMPORTS)).toHaveLength(2);
    const bodies = api.callsTo(IMPORTS).map((c) => c.body as FormData);
    expect(bodies.map((b) => (b.get('file') as File).name)).toEqual(['a.xml', 'lote.zip']);
    expect(bodies.every((b) => b.get('companyId') === 'c-matriz')).toBe(true);
  });
  it('requires a company when all CNPJs are selected', async () => {
    const { user } = renderDialog(null);
    await user.upload(await screen.findByLabelText(FILES), xml);
    await user.click(screen.getByRole('button', { name: 'Importar' }));
    expect(screen.getByLabelText('Empresa')).toHaveAccessibleDescription(
      'Selecione a empresa dos documentos.',
    );
  });
});
