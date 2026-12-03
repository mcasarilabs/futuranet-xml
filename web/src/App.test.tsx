import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { appRoutes } from './router';
import { apiError, mockApi, type MockHandler } from './test/mock-api';
import { ADMIN, COMPANY_FILIAL, COMPANY_MATRIZ, makeDashboard } from './test/fixtures';

export function mockShellApi(extra: Record<string, MockHandler> = {}) {
  return mockApi({
    'GET /api/auth/me': { user: ADMIN },
    'GET /api/companies': { items: [COMPANY_MATRIZ, COMPANY_FILIAL] },
    'GET /api/notifications': { items: [] },
    'GET /api/xml-manager/dashboard': makeDashboard(),
    ...extra,
  });
}
export function renderApp(path: string) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  render(<App router={router} />);
  return router;
}

describe('App', () => {
  it('sends anonymous users to the login page', async () => {
    mockShellApi({
      'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'Sessão expirada. Entre novamente.'),
    });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });
  it('renders the shell around an unknown page', async () => {
    mockShellApi({ 'GET /api/xml-manager/dashboard': makeDashboard({ sefazHealth: null }) });
    renderApp('/rota-inexistente');
    expect(await screen.findByText('Página não encontrada')).toBeInTheDocument();
    expect(screen.getByText('GestorXML')).toBeInTheDocument();
    for (const group of ['Gestor de XML', 'Cadastros', 'Sistema']) {
      expect(screen.getByRole('button', { name: group })).toBeInTheDocument();
    }
    expect(await screen.findByRole('button', { name: 'Todos os CNPJs' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('SEFAZ Nacional • Sem leituras');
    expect(
      screen.getByRole('button', { name: 'Menu do usuário: Marina Costa' }),
    ).toBeInTheDocument();
  });
  it('redirects / to the dashboard path', async () => {
    mockShellApi();
    const router = renderApp('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/xml-manager/dashboard'));
    expect(
      await screen.findByRole('link', { name: 'Fila de recuperação 12 pendentes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('SEFAZ Nacional • Operacional');
  });
  it('mounts the Empresas page at /companies', async () => {
    mockShellApi({ 'GET /api/certificates': { items: [] } });
    renderApp('/companies');
    expect(await screen.findByRole('heading', { level: 1, name: 'Empresas' })).toBeInTheDocument();
  });
  it('mounts the Certificados page at /certificates', async () => {
    mockShellApi({ 'GET /api/certificates': { items: [] } });
    renderApp('/certificates');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Certificados' }),
    ).toBeInTheDocument();
  });
  it('mounts Configurações with the xml-manager import/export section at /settings', async () => {
    mockShellApi({ 'GET /api/settings': { manualCiencia: false } });
    renderApp('/settings');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Importar e exportar XMLs' })).toBeInTheDocument();
  });
  it('mounts the Usuários page at /users', async () => {
    mockShellApi({ 'GET /api/users': { items: [] } });
    renderApp('/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'Usuários' })).toBeInTheDocument();
  });
});
