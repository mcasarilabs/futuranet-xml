import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from './render';
import { useAuth } from '../shared/auth/AuthProvider';
import { useCompanySelection } from '../shared/selection/CompanySelectionProvider';
import { usePeriod } from '../shared/selection/PeriodProvider';

function Probe() {
  const auth = useAuth();
  const selection = useCompanySelection();
  const period = usePeriod();
  return (
    <p data-testid="probe">{`${auth.status}|${auth.user?.name ?? '-'}|${selection.companies.length}|${selection.selectedCompanyId ?? 'all'}|${period.value.length}`}</p>
  );
}

describe('renderWithProviders', () => {
  it('renders with an authenticated admin, default companies and a period', async () => {
    const { api } = renderWithProviders(<Probe />);
    await waitFor(() =>
      expect(screen.getByTestId('probe')).toHaveTextContent('authenticated|Marina Costa|2|all|7'),
    );
    expect(api.callsTo('GET /api/auth/me')).toHaveLength(1);
  });
  it('supports anonymous sessions and a preselected company', async () => {
    renderWithProviders(<Probe />, { auth: 'anonymous', selectedCompanyId: 'c-filial' });
    await waitFor(() =>
      expect(screen.getByTestId('probe')).toHaveTextContent('anonymous|-|2|c-filial|7'),
    );
  });
});
