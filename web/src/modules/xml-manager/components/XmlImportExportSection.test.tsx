import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { XmlImportExportSection } from './XmlImportExportSection';
import { renderWithProviders } from '../../../test/render';

describe('XmlImportExportSection', () => {
  it('offers XML import and explains the export', async () => {
    renderWithProviders(<XmlImportExportSection />);
    expect(
      await screen.findByRole('region', { name: 'Importar e exportar XMLs' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Arquivos (.xml ou .zip)')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Para exportar, selecione os documentos no Explorador de XML e clique em "Exportar ZIP" (até 5.000 arquivos por vez).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o Explorador de XML' })).toHaveAttribute(
      'href',
      '/xml-manager/explorer',
    );
  });
});
