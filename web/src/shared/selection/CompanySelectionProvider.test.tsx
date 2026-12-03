import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CompanySelectionProvider, useCompanySelection } from './CompanySelectionProvider';
import { createQueryClient } from '../api/query-client';
import { mockApi } from '../../test/mock-api';
import { COMPANY_FILIAL, COMPANY_MATRIZ } from '../../test/fixtures';

function Probe() {
  const s = useCompanySelection();
  return (
    <div>
      <p data-testid="sel">{`${s.selectedCompanyId ?? 'all'}|${s.companies.map((c) => c.id).join(',')}`}</p>
      <button type="button" onClick={() => s.select('c-filial')}>
        filial
      </button>
      <button type="button" onClick={() => s.select(null)}>
        todos
      </button>
    </div>
  );
}
function renderProbe() {
  mockApi({ 'GET /api/companies': { items: [COMPANY_MATRIZ, COMPANY_FILIAL] } });
  return render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <CompanySelectionProvider>
        <Probe />
      </CompanySelectionProvider>
    </QueryClientProvider>,
  );
}
const sel = () => screen.getByTestId('sel');

describe('CompanySelectionProvider', () => {
  it('defaults to all companies and lists the tenant companies', async () => {
    renderProbe();
    await waitFor(() => expect(sel()).toHaveTextContent('all|c-matriz,c-filial'));
  });
  it('restores the selection from localStorage', async () => {
    localStorage.setItem('gx.selectedCompanyId', 'c-filial');
    renderProbe();
    await waitFor(() => expect(sel()).toHaveTextContent('c-filial|c-matriz,c-filial'));
  });
  it('ignores a stored id that is not in the list', async () => {
    localStorage.setItem('gx.selectedCompanyId', 'c-outro-tenant');
    renderProbe();
    await waitFor(() => expect(sel()).toHaveTextContent('all|c-matriz,c-filial'));
  });
  it('persists and clears the selection', async () => {
    const user = userEvent.setup();
    renderProbe();
    await waitFor(() => expect(sel()).toHaveTextContent('c-matriz'));
    await user.click(screen.getByRole('button', { name: 'filial' }));
    expect(localStorage.getItem('gx.selectedCompanyId')).toBe('c-filial');
    await user.click(screen.getByRole('button', { name: 'todos' }));
    expect(localStorage.getItem('gx.selectedCompanyId')).toBeNull();
    expect(sel()).toHaveTextContent('all|');
  });
});
