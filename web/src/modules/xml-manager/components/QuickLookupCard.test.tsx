import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuickLookupCard } from './QuickLookupCard';
import { renderWithProviders } from '../../../test/render';
import { apiError } from '../../../test/mock-api';
import { VALID_ACCESS_KEY } from '../../../test/fixtures';

const LOOKUP = 'POST /api/xml-manager/companies/:id/lookups/access-key';
const renderCard = (api = {}, selectedCompanyId: string | null = 'c-matriz') =>
  renderWithProviders(<QuickLookupCard />, { selectedCompanyId, api });

describe('QuickLookupCard', () => {
  it('masks the access key in groups of four', async () => {
    const { user } = renderCard();
    expect(
      await screen.findByRole('region', { name: 'Consulta Rápida por Chave' }),
    ).toBeInTheDocument();
    const input = screen.getByLabelText('Chave de acesso');
    expect(input).toHaveAttribute('placeholder', '44 dígitos da chave de acesso');
    await user.type(input, '35261198');
    expect(input).toHaveValue('3526 1198');
  });
  it('requires 44 digits', async () => {
    const { user, api } = renderCard();
    await user.type(await screen.findByLabelText('Chave de acesso'), '1234567890');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByLabelText('Chave de acesso')).toHaveAccessibleDescription(
      'Informe os 44 dígitos da chave de acesso.',
    );
    expect(api.callsTo(LOOKUP)).toHaveLength(0);
  });
  it('validates the check digit', async () => {
    const { user } = renderCard();
    await user.type(
      await screen.findByLabelText('Chave de acesso'),
      VALID_ACCESS_KEY.slice(0, 43) + '1',
    );
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByLabelText('Chave de acesso')).toHaveAccessibleDescription(
      'Chave de acesso inválida: dígito verificador não confere.',
    );
  });
  it('looks up a valid key and links to the stored document', async () => {
    const { user, api } = renderCard({ [LOOKUP]: { status: 'FOUND', documentId: 'doc-1' } });
    await user.type(await screen.findByLabelText('Chave de acesso'), VALID_ACCESS_KEY);
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Documento encontrado e armazenado.',
    );
    expect(screen.getByRole('link', { name: 'Abrir no Explorador' })).toHaveAttribute(
      'href',
      '/xml-manager/explorer?documentId=doc-1',
    );
    expect(api.callsTo(LOOKUP)[0]).toMatchObject({
      params: { id: 'c-matriz' },
      body: { chNFe: VALID_ACCESS_KEY },
    });
  });
  it('shows the SEFAZ answer when the key is not found', async () => {
    const { user } = renderCard({
      [LOOKUP]: {
        status: 'NOT_FOUND',
        cStat: '217',
        message:
          'A SEFAZ não retornou o documento: Rejeição: NF-e não consta na base de dados da SEFAZ (código 217).',
      },
    });
    await user.type(await screen.findByLabelText('Chave de acesso'), VALID_ACCESS_KEY);
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A SEFAZ não retornou o documento: Rejeição: NF-e não consta na base de dados da SEFAZ (código 217).',
    );
  });
  it('shows the server message when the CNPJ is locked', async () => {
    const { user } = renderCard({
      [LOOKUP]: apiError(409, 'COMPANY_LOCKED', 'CNPJ bloqueado pela SEFAZ até 12:05.'),
    });
    await user.type(await screen.findByLabelText('Chave de acesso'), VALID_ACCESS_KEY);
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'CNPJ bloqueado pela SEFAZ até 12:05.',
    );
  });
  it('asks for a CNPJ when several companies are in scope', async () => {
    renderCard({}, null);
    expect(
      await screen.findByText('Selecione um CNPJ no menu lateral para consultar.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeDisabled();
  });
});
