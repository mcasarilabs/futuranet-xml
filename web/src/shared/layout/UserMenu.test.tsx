import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UserMenu, userInitials } from './UserMenu';
import { renderWithProviders } from '../../test/render';
import { mockResponse } from '../../test/mock-api';

describe('UserMenu', () => {
  it('shows initials and the user name', async () => {
    renderWithProviders(<UserMenu />);
    const button = await screen.findByRole('button', { name: 'Menu do usuário: Marina Costa' });
    expect(button).toHaveTextContent('MC');
    expect(button).toHaveTextContent('Marina Costa');
    expect(userInitials('marina')).toBe('M');
  });
  it('opens a menu with "Sair"', async () => {
    const { user } = renderWithProviders(<UserMenu />);
    const button = await screen.findByRole('button', { name: 'Menu do usuário: Marina Costa' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Sair' })).toBeInTheDocument();
  });
  it('logs out and goes to /login', async () => {
    const { user, api } = renderWithProviders(<UserMenu />, {
      api: { 'POST /api/auth/logout': mockResponse(204) },
      extraRoutes: [{ path: '/login', element: <p>tela de login</p> }],
    });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário: Marina Costa' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sair' }));
    expect(await screen.findByText('tela de login')).toBeInTheDocument();
    expect(api.callsTo('POST /api/auth/logout')).toHaveLength(1);
  });
});
