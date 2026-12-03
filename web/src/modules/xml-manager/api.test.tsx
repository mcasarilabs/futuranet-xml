import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { computeSefazLogDot, useDashboard, useSyncState, useXmlManagerShellStatus } from './api';
import { renderWithProviders } from '../../test/render';
import { makeDashboard, makeSyncState, NOW } from '../../test/fixtures';

function DashboardProbe() {
  const q = useDashboard();
  return <p data-testid="dash">{q.data ? q.data.kpis.received.count : 'loading'}</p>;
}
function StatusProbe() {
  const s = useXmlManagerShellStatus();
  return (
    <p data-testid="status">{`${s.recoveryCount}|${s.sefazLogDot}|${s.sefazHealth ?? 'null'}`}</p>
  );
}
function SyncProbe({ id }: { id: string | null }) {
  const q = useSyncState(id);
  return <p data-testid="sync">{q.data?.status ?? 'none'}</p>;
}
const dashboardApi = { 'GET /api/xml-manager/dashboard': makeDashboard() };

describe('xml-manager api hooks', () => {
  it('requests the dashboard for the selected company and period', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const { api } = renderWithProviders(<DashboardProbe />, {
      selectedCompanyId: 'c-matriz',
      api: dashboardApi,
    });
    await waitFor(() => expect(screen.getByTestId('dash')).toHaveTextContent('14820'));
    const q = api.callsTo('GET /api/xml-manager/dashboard')[0]?.query;
    expect([q?.get('companyId'), q?.get('from'), q?.get('to')]).toEqual([
      'c-matriz',
      '2026-11-01',
      '2026-11-30',
    ]);
  });
  it('omits companyId when all companies are selected', async () => {
    const { api } = renderWithProviders(<DashboardProbe />, { api: dashboardApi });
    await waitFor(() => expect(screen.getByTestId('dash')).toHaveTextContent('14820'));
    expect(api.callsTo('GET /api/xml-manager/dashboard')[0]?.query.has('companyId')).toBe(false);
  });
  it('polls the dashboard every 5 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { api } = renderWithProviders(<DashboardProbe />, { api: dashboardApi });
    await waitFor(() => expect(api.callsTo('GET /api/xml-manager/dashboard')).toHaveLength(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await waitFor(() => expect(api.callsTo('GET /api/xml-manager/dashboard')).toHaveLength(2));
  });
  it('computes the Log SEFAZ dot from company statuses', () => {
    expect(
      computeSefazLogDot([
        { status: 'ACTIVE' },
        { status: 'WAITING_WINDOW' },
        { status: 'RECOVERING_GAPS' },
      ]),
    ).toBe('ok');
    expect(computeSefazLogDot([{ status: 'ACTIVE' }, { status: 'BACKOFF' }])).toBe('warning');
    expect(computeSefazLogDot([{ status: 'BACKOFF' }, { status: 'LOCKED_656' }])).toBe('danger');
    expect(computeSefazLogDot([{ status: 'PAUSED_AUTH' }])).toBe('danger');
    expect(computeSefazLogDot([{ status: 'PAUSED_AUDIT' }])).toBe('danger');
  });
  it('maps the dashboard into the shell status', async () => {
    renderWithProviders(<StatusProbe />, {
      api: { 'GET /api/xml-manager/dashboard': makeDashboard({ sefazHealth: 'UNSTABLE' }) },
    });
    expect(screen.getByTestId('status')).toHaveTextContent('0|ok|null');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('12|ok|UNSTABLE'));
  });
  it('loads the sync state only for a concrete company', async () => {
    const { api, unmount } = renderWithProviders(<SyncProbe id="c-matriz" />, {
      api: {
        'GET /api/xml-manager/companies/:id/sync-state': makeSyncState({ status: 'LOCKED_656' }),
      },
    });
    await waitFor(() => expect(screen.getByTestId('sync')).toHaveTextContent('LOCKED_656'));
    expect(api.callsTo('GET /api/xml-manager/companies/:id/sync-state')[0]?.params).toEqual({
      id: 'c-matriz',
    });
    unmount();
    const second = renderWithProviders(<SyncProbe id={null} />);
    expect(screen.getByTestId('sync')).toHaveTextContent('none');
    expect(second.api.callsTo('GET /api/xml-manager/companies/:id/sync-state')).toHaveLength(0);
  });
});
