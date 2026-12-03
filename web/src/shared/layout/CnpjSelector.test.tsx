import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CnpjSelector } from './CnpjSelector';
import { CompanySelectionProvider } from '../selection/CompanySelectionProvider';
import { createQueryClient } from '../api/query-client';
import { mockApi } from '../../test/mock-api';
import { COMPANY_FILIAL, COMPANY_MATRIZ } from '../../test/fixtures';

function renderSelector() {
  mockApi({ 'GET /api/companies': { items: [COMPANY_MATRIZ, COMPANY_FILIAL] } });
  return render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <CompanySelectionProvider>
        <CnpjSelector />
      </CompanySelectionProvider>
    </QueryClientProvider>,
  );
}

describe('CnpjSelector', () => {
  it('shows "Todos os CNPJs" collapsed by default', async () => {
    renderSelector();
    const button = await screen.findByRole('button', { name: 'Todos os CNPJs' });
    expect(button).toHaveAttribute('aria-haspopup', 'listbox');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
  it('lists all options when opened', async () => {
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole('button', { name: 'Todos os CNPJs' }));
    const list = screen.getByRole('listbox', { name: 'Selecionar CNPJ' });
    expect(list).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Todos os CNPJs',
      'Matriz • CNPJ 12.345.678/0001-95',
      'Filial • CNPJ 12.345.678/0002-76',
    ]);
    expect(screen.getByRole('option', { name: 'Todos os CNPJs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
  it('selects a company, closes and persists it', async () => {
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole('button', { name: 'Todos os CNPJs' }));
    await screen.findByRole('option', { name: 'Filial • CNPJ 12.345.678/0002-76' });
    await user.click(screen.getByRole('option', { name: 'Filial • CNPJ 12.345.678/0002-76' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Filial • CNPJ 12.345.678/0002-76' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem('gx.selectedCompanyId')).toBe('c-filial');
  });
  it('closes on Escape', async () => {
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole('button', { name: 'Todos os CNPJs' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Todos os CNPJs' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
