import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SyncStateDrawer } from './SyncStateDrawer';
import { renderWithProviders } from '../../../test/render';
import { makeSyncState } from '../../../test/fixtures';
import type { SyncStateView } from '../../../shared/api/types';

const STATE = 'GET /api/xml-manager/companies/:id/sync-state';
const ACTION = (kind: string) => `POST /api/xml-manager/companies/:id/actions/${kind}`;
const value = (label: string) => screen.getByText(label).nextElementSibling;
function renderDrawer(state: SyncStateView, auth: 'admin' | 'member' = 'admin') {
  const onClose = vi.fn();
  const r = renderWithProviders(<SyncStateDrawer companyId="c-matriz" onClose={onClose} />, {
    auth,
    api: {
      [STATE]: state,
      [ACTION('resume')]: makeSyncState(),
      [ACTION('resync')]: makeSyncState(),
      [ACTION('accept-large-gap')]: makeSyncState(),
    },
  });
  return { ...r, onClose };
}

describe('SyncStateDrawer', () => {
  it('shows the full sync detail', async () => {
    renderDrawer(makeSyncState({ maxNsu: null }));
    expect(
      await screen.findByRole('dialog', {
        name: 'Sincronização • Matriz • CNPJ 12.345.678/0001-95',
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Ativo')).toBeInTheDocument();
    expect(value('Último NSU local')).toHaveTextContent('000000000000042');
    expect(value('Máx. NSU')).toHaveTextContent('—');
    expect(value('Cota de consultas pontuais (60 min)')).toHaveTextContent('3 / 18');
    expect(value('Próxima consulta')).toHaveTextContent('Imediata');
    expect(value('Último retorno da SEFAZ')).toHaveTextContent('137 — Nenhum documento localizado');
  });
  it('hides admin actions from members', async () => {
    renderDrawer(makeSyncState({ status: 'PAUSED_AUDIT', pauseReason: 'AUDIT_589' }), 'member');
    expect(await screen.findByText('Pausado — requer revisão')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retomar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ressincronizar' })).toBeNull();
  });
  it('lets an admin resume a certificate pause', async () => {
    const { user, api } = renderDrawer(
      makeSyncState({ status: 'PAUSED_AUTH', pauseReason: 'CERT_ERROR_593' }),
    );
    expect(await screen.findByText('Erro de certificado (cStat 593)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ressincronizar' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retomar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Ação registrada.');
    expect(api.callsTo(ACTION('resume'))[0]?.params).toEqual({ id: 'c-matriz' });
  });
  it('offers resume and resync for an audit pause', async () => {
    renderDrawer(makeSyncState({ status: 'PAUSED_AUDIT', pauseReason: 'REQUEST_INVALID_215' }));
    expect(
      await screen.findByText('Requisição rejeitada pela SEFAZ (cStat 215)'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retomar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ressincronizar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar lacuna grande' })).toBeNull();
  });
  it('validates and sends the resync NSU', async () => {
    const { user, api } = renderDrawer(
      makeSyncState({ status: 'PAUSED_AUDIT', pauseReason: 'AUDIT_589' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Ressincronizar' }));
    expect(
      screen.getByText(
        'Os NSUs pendentes até este valor serão descartados. Use o ultNSU informado pela SEFAZ.',
      ),
    ).toBeInTheDocument();
    const input = screen.getByLabelText('Novo último NSU');
    await user.type(input, 'abc');
    await user.click(screen.getByRole('button', { name: 'Confirmar ressincronização' }));
    expect(input).toHaveAccessibleDescription('Informe um NSU válido (apenas números).');
    expect(api.callsTo(ACTION('resync'))).toHaveLength(0);
    await user.clear(input);
    await user.type(input, '120');
    await user.click(screen.getByRole('button', { name: 'Confirmar ressincronização' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Ação registrada.');
    expect(api.callsTo(ACTION('resync'))[0]?.body).toEqual({ ultNsu: 120 });
  });
  it('lets an admin accept a large gap', async () => {
    const { user, api } = renderDrawer(
      makeSyncState({ status: 'PAUSED_AUDIT', pauseReason: 'GAP_TOO_LARGE' }),
    );
    expect(
      await screen.findByText('Lacuna grande demais para recuperação automática'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aceitar lacuna grande' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Ação registrada.');
    expect(api.callsTo(ACTION('accept-large-gap'))).toHaveLength(1);
  });
  it('has no actions while active and closes on Escape', async () => {
    const { user, onClose } = renderDrawer(makeSyncState());
    await screen.findByText('Ativo');
    expect(screen.queryByRole('button', { name: 'Retomar' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
