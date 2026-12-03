import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessKeyLookupPage } from './AccessKeyLookupPage';
import { xmlManagerRoutes } from '../routes';
import { XM_PATHS } from '../paths';
import { renderWithProviders } from '../../../test/render';
import { makeSyncState, NOW } from '../../../test/fixtures';
import type { SyncStateView } from '../../../shared/api/types';

const STATE = 'GET /api/xml-manager/companies/:id/sync-state';
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const renderPage = (
  state: SyncStateView = makeSyncState(),
  selectedCompanyId: string | null = 'c-matriz',
) => renderWithProviders(<AccessKeyLookupPage />, { selectedCompanyId, api: { [STATE]: state } });

describe('AccessKeyLookupPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('shows the hourly quota and an enabled lookup', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Consulta por chave' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Consultas pontuais na última hora: 3 / 18'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'A SEFAZ permite até 18 consultas por chave ou NSU por hora para cada CNPJ. A recuperação automática usa no máximo 15.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeEnabled();
  });
  it('disables the lookup during a 656 lock and shows the countdown', async () => {
    renderPage(makeSyncState({ status: 'LOCKED_656', lockedUntil: at((58 * 60 + 40) * 1000) }));
    expect(
      await screen.findByText('Consultas bloqueadas pela SEFAZ. Nova consulta em 58:40.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeDisabled();
  });
  it('disables the lookup during a backoff', async () => {
    renderPage(makeSyncState({ status: 'BACKOFF', backoffUntil: at((4 * 60 + 59) * 1000) }));
    expect(
      await screen.findByText('SEFAZ indisponível. Nova tentativa em 04:59.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeDisabled();
  });
  it('disables the lookup when the hourly quota is used up', async () => {
    renderPage(makeSyncState({ quota: { used: 18, limit: 18, retryAt: at(10 * 60 * 1000) } }));
    expect(
      await screen.findByText(
        'Limite de consultas da última hora atingido. Nova consulta em 10:00.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeDisabled();
  });
  it('disables the lookup while the CNPJ is paused', async () => {
    renderPage(makeSyncState({ status: 'PAUSED_AUTH', pauseReason: 'CERT_ERROR_593' }));
    expect(
      await screen.findByText('Sincronização pausada para este CNPJ. Consultas indisponíveis.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Consultar' })).toBeDisabled();
  });
  it('asks for a CNPJ when all are selected', async () => {
    const { api } = renderPage(makeSyncState(), null);
    expect(
      await screen.findByText('Selecione um CNPJ no menu lateral para consultar por chave.'),
    ).toBeInTheDocument();
    expect(api.callsTo(STATE)).toHaveLength(0);
  });
  it('is registered at /xml-manager/lookup', () => {
    expect(xmlManagerRoutes.map((r) => r.path)).toContain(XM_PATHS.lookup);
  });
});
