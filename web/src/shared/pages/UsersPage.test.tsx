import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UsersPage } from './UsersPage';
import { renderWithProviders } from '../../test/render';
import { makeUser } from '../../test/fixtures';

const users = [
  makeUser(),
  makeUser({ id: 'u-member', name: 'João Lima', email: 'joao@empresa.com.br', role: 'member' }),
  makeUser({
    id: 'u-3',
    name: 'Carlos Dias',
    email: 'carlos@empresa.com.br',
    role: 'member',
    disabledAt: '2026-11-20T12:00:00.000Z',
  }),
];
const api = {
  'GET /api/users': { items: users },
  'POST /api/users': makeUser({ id: 'u-4' }),
  'PATCH /api/users/:id': makeUser(),
};
const row = (name: string) => screen.getByRole('cell', { name }).closest('tr') as HTMLElement;

describe('UsersPage', () => {
  it('is restricted to admins', async () => {
    const { api: calls } = renderWithProviders(<UsersPage />, { auth: 'member', api });
    expect(await screen.findByText('Acesso restrito a administradores.')).toBeInTheDocument();
    expect(calls.callsTo('GET /api/users')).toHaveLength(0);
  });
  it('lists users with role and status', async () => {
    renderWithProviders(<UsersPage />, { api });
    expect(await screen.findByRole('heading', { level: 1, name: 'Usuários' })).toBeInTheDocument();
    await screen.findByRole('cell', { name: 'Marina Costa' });
    expect(within(row('Marina Costa')).getByText('marina@empresa.com.br')).toBeInTheDocument();
    expect(within(row('Marina Costa')).getByText('Administrador')).toBeInTheDocument();
    expect(within(row('Marina Costa')).getByText('Ativo')).toBeInTheDocument();
    expect(within(row('João Lima')).getByText('Membro')).toBeInTheDocument();
    expect(within(row('Carlos Dias')).getByText('Desativado')).toBeInTheDocument();
  });
  it('validates the invite form', async () => {
    const { user, api: calls } = renderWithProviders(<UsersPage />, { api });
    await user.click(await screen.findByRole('button', { name: 'Convidar usuário' }));
    expect(screen.getByLabelText('Nome')).toHaveAccessibleDescription('Informe o nome.');
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription(
      'Informe um e-mail válido.',
    );
    expect(screen.getByLabelText('Senha inicial')).toHaveAccessibleDescription(
      'A senha inicial deve ter pelo menos 10 caracteres.',
    );
    expect(calls.callsTo('POST /api/users')).toHaveLength(0);
  });
  it('invites a user with an initial password', async () => {
    const { user, api: calls } = renderWithProviders(<UsersPage />, { api });
    await user.type(await screen.findByLabelText('Nome'), 'Ana Souza');
    await user.type(screen.getByLabelText('E-mail'), 'ana@empresa.com.br');
    await user.selectOptions(screen.getByLabelText('Perfil'), 'Membro');
    await user.type(screen.getByLabelText('Senha inicial'), 'SenhaInicial1');
    await user.click(screen.getByRole('button', { name: 'Convidar usuário' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Usuário criado.');
    expect(calls.callsTo('POST /api/users')[0]?.body).toEqual({
      name: 'Ana Souza',
      email: 'ana@empresa.com.br',
      role: 'member',
      password: 'SenhaInicial1',
    });
  });
  it('deactivates other users but not oneself', async () => {
    const { user, api: calls } = renderWithProviders(<UsersPage />, { api });
    await screen.findByRole('cell', { name: 'Marina Costa' });
    expect(within(row('Marina Costa')).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reativar Carlos Dias' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Desativar João Lima' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Usuário atualizado.');
    expect(calls.callsTo('PATCH /api/users/:id')[0]).toMatchObject({
      params: { id: 'u-member' },
      body: { disabled: true },
    });
  });
});
