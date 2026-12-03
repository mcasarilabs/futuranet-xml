import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoginPage } from './LoginPage';
import { renderWithProviders } from '../../test/render';
import { apiError } from '../../test/mock-api';
import { ADMIN } from '../../test/fixtures';

const renderLogin = (api = {}) =>
  renderWithProviders(<LoginPage />, {
    auth: 'anonymous',
    route: '/login',
    path: '/login',
    api,
    extraRoutes: [{ path: '/', element: <p>início</p> }],
  });

describe('LoginPage', () => {
  it('renders the pt-BR login form', async () => {
    renderLogin();
    expect(await screen.findByRole('heading', { name: 'GestorXML' })).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });
  it('validates required fields without calling the API', async () => {
    const { user, api } = renderLogin();
    await user.click(await screen.findByRole('button', { name: 'Entrar' }));
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('Informe o e-mail.');
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Informe a senha.');
    expect(api.callsTo('POST /api/auth/login')).toHaveLength(0);
  });
  it('shows the server message when credentials are wrong', async () => {
    const { user } = renderLogin({
      'POST /api/auth/login': apiError(401, 'UNAUTHENTICATED', 'E-mail ou senha inválidos.'),
    });
    await user.type(await screen.findByLabelText('E-mail'), 'marina@empresa.com.br');
    await user.type(screen.getByLabelText('Senha'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.');
  });
  it('navigates to the home page after logging in', async () => {
    const { user } = renderLogin({ 'POST /api/auth/login': { user: ADMIN } });
    await user.type(await screen.findByLabelText('E-mail'), 'marina@empresa.com.br');
    await user.type(screen.getByLabelText('Senha'), 'segredo123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('início')).toBeInTheDocument();
  });
});
