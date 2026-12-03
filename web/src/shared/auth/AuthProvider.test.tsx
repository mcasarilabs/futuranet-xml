import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { AuthProvider, useAuth } from './AuthProvider';
import { createQueryClient } from '../api/query-client';
import { apiError, mockApi, mockResponse } from '../../test/mock-api';
import { ADMIN, MEMBER } from '../../test/fixtures';

function Probe() {
  const auth = useAuth();
  const [error, setError] = useState('');
  return (
    <div>
      <p data-testid="state">{`${auth.status}:${auth.user?.name ?? '-'}:${auth.isAdmin ? 'admin' : 'no-admin'}`}</p>
      <button
        type="button"
        onClick={() =>
          auth.login('marina@empresa.com.br', 'segredo123').catch((e: Error) => setError(e.message))
        }
      >
        login
      </button>
      <button type="button" onClick={() => void auth.logout()}>
        logout
      </button>
      <p role="alert">{error}</p>
    </div>
  );
}
const renderProbe = () =>
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
const state = () => screen.getByTestId('state');
const UNAUTH = apiError(401, 'UNAUTHENTICATED', 'Sessão expirada. Entre novamente.');

describe('AuthProvider', () => {
  it('loads the current user from GET /auth/me', async () => {
    mockApi({ 'GET /api/auth/me': { user: ADMIN } });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('authenticated:Marina Costa:admin'));
  });
  it('is anonymous when /auth/me answers 401', async () => {
    mockApi({ 'GET /api/auth/me': UNAUTH });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('anonymous:-:no-admin'));
  });
  it('logs in and stores the returned user', async () => {
    const api = mockApi({ 'GET /api/auth/me': UNAUTH, 'POST /api/auth/login': { user: ADMIN } });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('anonymous'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'login' }));
    await waitFor(() => expect(state()).toHaveTextContent('authenticated:Marina Costa:admin'));
    expect(api.callsTo('POST /api/auth/login')[0]?.body).toEqual({
      email: 'marina@empresa.com.br',
      password: 'segredo123',
    });
  });
  it('propagates the server pt-BR message when login fails', async () => {
    mockApi({
      'GET /api/auth/me': UNAUTH,
      'POST /api/auth/login': apiError(401, 'UNAUTHENTICATED', 'E-mail ou senha inválidos.'),
    });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('anonymous'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'login' }));
    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeInTheDocument();
  });
  it('logs out', async () => {
    const api = mockApi({
      'GET /api/auth/me': { user: ADMIN },
      'POST /api/auth/logout': mockResponse(204),
    });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('authenticated'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'logout' }));
    await waitFor(() => expect(state()).toHaveTextContent('anonymous:-:no-admin'));
    expect(api.callsTo('POST /api/auth/logout')).toHaveLength(1);
  });
  it('is not admin for a member', async () => {
    mockApi({ 'GET /api/auth/me': { user: MEMBER } });
    renderProbe();
    await waitFor(() => expect(state()).toHaveTextContent('authenticated:João Lima:no-admin'));
  });
});
