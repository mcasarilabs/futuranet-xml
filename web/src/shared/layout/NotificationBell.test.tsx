import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NotificationBell } from './NotificationBell';
import { renderWithProviders } from '../../test/render';
import { makeNotification, NOW } from '../../test/fixtures';
import { mockResponse } from '../../test/mock-api';

const unread = makeNotification();
const read = makeNotification({
  id: 'n-2',
  message: 'Sincronização retomada.',
  createdAt: '2026-11-28T11:00:00.000Z',
  readAt: NOW.toISOString(),
});

describe('NotificationBell', () => {
  it('shows the unread count in its accessible name', async () => {
    renderWithProviders(<NotificationBell />, {
      api: { 'GET /api/notifications': { items: [unread, read] } },
    });
    expect(
      await screen.findByRole('button', { name: 'Notificações — 1 não lidas' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });
  it('lists notifications with their date', async () => {
    const { user } = renderWithProviders(<NotificationBell />, {
      api: { 'GET /api/notifications': { items: [unread, read] } },
    });
    await user.click(await screen.findByRole('button', { name: 'Notificações — 1 não lidas' }));
    expect(
      screen.getByText('O certificado EMPRESA EXEMPLO LTDA vence em 7 dias.'),
    ).toBeInTheDocument();
    expect(screen.getByText('29/11/2026 08:00')).toBeInTheDocument();
  });
  it('marks a notification as read', async () => {
    const { user, api } = renderWithProviders(<NotificationBell />, {
      api: {
        'GET /api/notifications': { items: [unread] },
        'POST /api/notifications/:id/read': mockResponse(204),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Notificações — 1 não lidas' }));
    api.set('GET /api/notifications', { items: [{ ...unread, readAt: NOW.toISOString() }] });
    await user.click(screen.getByRole('button', { name: 'Marcar como lida' }));
    expect(api.callsTo('POST /api/notifications/:id/read')[0]?.params).toEqual({ id: 'n-1' });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notificações' })).toBeInTheDocument(),
    );
  });
  it('shows an empty message', async () => {
    const { user } = renderWithProviders(<NotificationBell />);
    await user.click(await screen.findByRole('button', { name: 'Notificações' }));
    expect(screen.getByText('Nenhuma notificação.')).toBeInTheDocument();
  });
});
