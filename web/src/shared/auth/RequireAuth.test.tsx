import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RequireAuth } from './RequireAuth';
import { renderWithProviders } from '../../test/render';

const protectedUi = (
  <RequireAuth>
    <p>conteúdo protegido</p>
  </RequireAuth>
);
const loginRoute = [{ path: '/login', element: <p>tela de login</p> }];

describe('RequireAuth', () => {
  it('redirects anonymous users to /login remembering the origin', async () => {
    const { router } = renderWithProviders(protectedUi, {
      auth: 'anonymous',
      route: '/xml-manager/explorer',
      path: '/xml-manager/explorer',
      extraRoutes: loginRoute,
    });
    expect(await screen.findByText('tela de login')).toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.state).toEqual({ from: '/xml-manager/explorer' }),
    );
  });
  it('renders children for customer users', async () => {
    renderWithProviders(protectedUi, { extraRoutes: loginRoute });
    expect(await screen.findByText('conteúdo protegido')).toBeInTheDocument();
  });
  it('tells platform users that their console is not available yet', async () => {
    renderWithProviders(protectedUi, { auth: 'platform', extraRoutes: loginRoute });
    expect(
      await screen.findByText(
        'O console da plataforma ainda não está disponível nesta versão. Use os comandos da CLI.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('conteúdo protegido')).toBeNull();
  });
});
