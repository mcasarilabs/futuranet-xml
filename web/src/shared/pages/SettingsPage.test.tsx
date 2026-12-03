import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SettingsPage } from './SettingsPage';
import { renderWithProviders } from '../../test/render';
import type { MockRequest } from '../../test/mock-api';

const HELP =
  'Desligado (padrão): a Ciência da Operação é enviada automaticamente para cada NF-e autorizada recebida em resumo, para que a SEFAZ libere o XML completo. Ligado: nada é enviado automaticamente; use o botão "Dar ciência" em cada nota.';
const api = {
  'GET /api/settings': { manualCiencia: false },
  'PATCH /api/settings': (req: MockRequest) => req.body,
};

describe('SettingsPage', () => {
  it('shows the ciência manual switch with its explanation', async () => {
    renderWithProviders(<SettingsPage />, { api });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeInTheDocument();
    const sw = await screen.findByRole('switch', { name: 'Ciência manual' });
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    expect(sw).toHaveAccessibleDescription(HELP);
  });
  it('lets an admin turn on ciência manual', async () => {
    const { user, api: calls } = renderWithProviders(<SettingsPage />, { api });
    const sw = await screen.findByRole('switch', { name: 'Ciência manual' });
    await user.click(sw);
    expect(await screen.findByRole('status')).toHaveTextContent('Configuração salva.');
    expect(calls.callsTo('PATCH /api/settings')[0]?.body).toEqual({ manualCiencia: true });
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });
  it('is read-only for members', async () => {
    renderWithProviders(<SettingsPage />, { auth: 'member', api });
    expect(await screen.findByRole('switch', { name: 'Ciência manual' })).toBeDisabled();
    expect(
      screen.getByText('Somente administradores podem alterar esta configuração.'),
    ).toBeInTheDocument();
  });
  it('renders extra module sections', async () => {
    renderWithProviders(<SettingsPage sections={<p>seção do módulo</p>} />, { api });
    expect(await screen.findByText('seção do módulo')).toBeInTheDocument();
  });
});
