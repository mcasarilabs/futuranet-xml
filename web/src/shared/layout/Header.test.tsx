import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';
import { ShellContext } from './shell-context';
import { usePeriod } from '../selection/PeriodProvider';
import { renderWithProviders } from '../../test/render';
import { NOW, VALID_ACCESS_KEY } from '../../test/fixtures';

function PeriodProbe() {
  return <p data-testid="from">{usePeriod().from}</p>;
}
const renderHeader = () =>
  renderWithProviders(
    <ShellContext.Provider value={{ searchPath: '/xml-manager/explorer' }}>
      <Header
        title="Painel de Gestão XML"
        subtitle="Visão consolidada"
        action={<button type="button">Importar XML</button>}
      />
      <PeriodProbe />
    </ShellContext.Provider>,
    {
      route: '/xml-manager/dashboard',
      path: '/xml-manager/dashboard',
      extraRoutes: [{ path: '/xml-manager/explorer', element: <p>explorador</p> }],
    },
  );

describe('Header', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('renders the title, subtitle and action', async () => {
    renderHeader();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Painel de Gestão XML' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Visão consolidada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importar XML' })).toBeInTheDocument();
  });
  it('sends the global search to the explorer', async () => {
    const { user, router } = renderHeader();
    const search = await screen.findByRole('searchbox', { name: 'Busca global' });
    expect(search).toHaveAttribute(
      'placeholder',
      'Buscar por chave de 44 dígitos, CNPJ ou número…',
    );
    await user.type(search, `  ${VALID_ACCESS_KEY} {Enter}`);
    expect(await screen.findByText('explorador')).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?q=${VALID_ACCESS_KEY}`);
  });
  it('ignores an empty search', async () => {
    const { user, router } = renderHeader();
    await user.type(await screen.findByRole('searchbox', { name: 'Busca global' }), '   {Enter}');
    expect(router.state.location.pathname).toBe('/xml-manager/dashboard');
  });
  it('selects the month period', async () => {
    const { user } = renderHeader();
    const select = await screen.findByRole('combobox', { name: 'Período' });
    expect(select).toHaveDisplayValue('Novembro 2026');
    await user.selectOptions(select, 'Outubro 2026');
    await waitFor(() => expect(screen.getByTestId('from')).toHaveTextContent('2026-10-01'));
  });
});
