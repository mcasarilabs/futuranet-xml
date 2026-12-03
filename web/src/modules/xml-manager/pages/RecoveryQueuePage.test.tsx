import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecoveryQueuePage } from './RecoveryQueuePage';
import { xmlManagerRoutes } from '../routes';
import { XM_PATHS } from '../paths';
import { renderWithProviders } from '../../../test/render';
import { makeRecoveryItem, NOW, paged } from '../../../test/fixtures';

const QUEUE = 'GET /api/xml-manager/companies/:id/recovery-queue';
const view = {
  ...paged([makeRecoveryItem()]),
  summary: { pending: 5, recovered: 6, notFoundDiscarded: 1, failed: 0, targetNsu: 120 },
};
const renderPage = (selectedCompanyId: string | null = 'c-matriz') =>
  renderWithProviders(<RecoveryQueuePage />, { selectedCompanyId, api: { [QUEUE]: view } });
type Api = ReturnType<typeof renderPage>['api'];
const lastQuery = (api: Api) => Object.fromEntries(api.callsTo(QUEUE).at(-1)?.query ?? []);

describe('RecoveryQueuePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('summarizes the recovery progress', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fila de recuperação' }),
    ).toBeInTheDocument();
    const summary = await screen.findByRole('region', { name: 'Resumo da recuperação' });
    await waitFor(() =>
      expect(within(summary).getByText('Pendentes').nextElementSibling).toHaveTextContent('5'),
    );
    expect(within(summary).getByText('Recuperados').nextElementSibling).toHaveTextContent('6');
    expect(within(summary).getByText('7 de 12 NSUs resolvidos')).toBeInTheDocument();
    expect(within(summary).getByText('NSU alvo: 000000000000120')).toBeInTheDocument();
  });
  it('lists pending items by default', async () => {
    const { api } = renderPage();
    expect(await screen.findByRole('tab', { name: 'Pendentes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await screen.findByText('000000000000101')).toBeInTheDocument();
    for (const text of [
      'Pendente',
      '2',
      '29/11/2026 12:30',
      '108 — Serviço Paralisado Momentaneamente',
    ]) {
      expect(screen.getByRole('cell', { name: text })).toBeInTheDocument();
    }
    expect(lastQuery(api)).toEqual({ status: 'PENDING', page: '1' });
  });
  it('switches status tabs', async () => {
    const { user, api } = renderPage();
    await screen.findByText('000000000000101');
    await user.click(screen.getByRole('tab', { name: 'Recuperados' }));
    expect(screen.getByRole('tab', { name: 'Recuperados' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() => expect(lastQuery(api)).toEqual({ status: 'RECOVERED', page: '1' }));
    await user.click(screen.getByRole('tab', { name: 'Todos' }));
    await waitFor(() => expect(lastQuery(api)).toEqual({ page: '1' }));
  });
  it('asks for a CNPJ when all are selected', async () => {
    const { api } = renderPage(null);
    expect(
      await screen.findByText('Selecione um CNPJ no menu lateral para ver a fila de recuperação.'),
    ).toBeInTheDocument();
    expect(api.callsTo(QUEUE)).toHaveLength(0);
  });
  it('is registered at /xml-manager/recovery', () => {
    expect(xmlManagerRoutes.map((r) => r.path)).toContain(XM_PATHS.recovery);
  });
});
