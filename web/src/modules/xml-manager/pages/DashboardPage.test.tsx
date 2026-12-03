import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { xmlManagerRoutes } from '../routes';
import { XM_PATHS } from '../paths';
import { renderWithProviders } from '../../../test/render';
import { apiError } from '../../../test/mock-api';
import { makeDashboard, makeSyncState, NOW } from '../../../test/fixtures';

const DASH = 'GET /api/xml-manager/dashboard';
const renderPage = (dashboard: unknown = makeDashboard()) =>
  renderWithProviders(<DashboardPage />, {
    api: {
      [DASH]: dashboard,
      'GET /api/xml-manager/companies/:id/sync-state': makeSyncState(),
    },
  });

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('renders the header and every dashboard section', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Painel de Gestão XML' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Visão consolidada de notas recebidas, manifestação e sincronização SEFAZ'),
    ).toBeInTheDocument();
    expect(await screen.findByText('14.820')).toBeInTheDocument();
    for (const name of [
      'Volume de Captura Diária',
      'Consulta Rápida por Chave',
      'Status Fila & SEFAZ',
      'Últimos XMLs Capturados',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });
  it('opens the import dialog from the header action', async () => {
    const { user } = renderPage();
    const button = await screen.findByRole('button', { name: 'Importar XML' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(screen.getByRole('dialog', { name: 'Importar XML' })).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });
  it('opens the sync drawer from a CNPJ status row', async () => {
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Matriz • Ativo • sincronizado 11:42' }),
    );
    expect(
      await screen.findByRole('dialog', {
        name: 'Sincronização • Matriz • CNPJ 12.345.678/0001-95',
      }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('shows the server error message', async () => {
    renderPage(apiError(500, 'INTERNAL', 'Falha ao carregar o painel.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao carregar o painel.');
  });
  it('is registered at /xml-manager/dashboard', () => {
    expect(xmlManagerRoutes.map((r) => r.path)).toContain(XM_PATHS.dashboard);
  });
});
