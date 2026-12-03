import { screen, within } from '@testing-library/react';
import { Building2, FileText } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Sidebar } from './Sidebar';
import type { NavGroup, ShellStatus } from './nav-types';
import { renderWithProviders } from '../../test/render';

const groups: NavGroup[] = [
  {
    id: 'xml-manager',
    labelKey: 'nav.group.xmlManager',
    icon: FileText,
    items: [
      { id: 'dashboard', labelKey: 'nav.dashboard', path: '/xml-manager/dashboard' },
      { id: 'explorer', labelKey: 'nav.explorer', path: '/xml-manager/explorer' },
      {
        id: 'recovery',
        labelKey: 'nav.recovery',
        path: '/xml-manager/recovery',
        badge: 'recoveryCount',
      },
      {
        id: 'sefaz-log',
        labelKey: 'nav.sefazLog',
        path: '/xml-manager/sefaz-log',
        badge: 'sefazHealth',
      },
    ],
  },
  {
    id: 'registry',
    labelKey: 'nav.group.registry',
    icon: Building2,
    items: [
      { id: 'companies', labelKey: 'nav.companies', path: '/companies' },
      { id: 'certificates', labelKey: 'nav.certificates', path: '/certificates' },
    ],
  },
];
const status: ShellStatus = {
  recoveryCount: 12,
  sefazLogDot: 'danger',
  sefazHealth: 'OPERATIONAL',
};
const renderSidebar = (s: ShellStatus = status) =>
  renderWithProviders(<Sidebar groups={groups} status={s} />, { route: '/xml-manager/explorer' });

describe('Sidebar', () => {
  it('shows the product name inside the main navigation landmark', async () => {
    renderSidebar();
    expect(await screen.findByText('GestorXML')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Menu principal' })).toBeInTheDocument();
  });
  it('opens only the group of the current route', async () => {
    renderSidebar();
    expect(await screen.findByRole('button', { name: 'Gestor de XML' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Explorador de XML' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Cadastros' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('link', { name: 'Empresas' })).toBeNull();
  });
  it('toggles groups when their header is clicked', async () => {
    const { user } = renderSidebar();
    await user.click(await screen.findByRole('button', { name: 'Cadastros' }));
    expect(screen.getByRole('link', { name: 'Empresas' })).toHaveAttribute('href', '/companies');
    await user.click(screen.getByRole('button', { name: 'Gestor de XML' }));
    expect(screen.getByRole('button', { name: 'Gestor de XML' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('link', { name: 'Painel' })).toBeNull();
  });
  it('shows the recovery count badge only when there are pending items', async () => {
    const { unmount } = renderSidebar();
    expect(
      await screen.findByRole('link', { name: 'Fila de recuperação 12 pendentes' }),
    ).toBeInTheDocument();
    unmount();
    renderSidebar({ ...status, recoveryCount: 0 });
    expect(await screen.findByRole('link', { name: 'Fila de recuperação' })).toBeInTheDocument();
  });
  it('shows the Log SEFAZ health dot', async () => {
    renderSidebar();
    const link = await screen.findByRole('link', { name: 'Log SEFAZ Status: bloqueio ou pausa' });
    expect(within(link).getByTestId('sefaz-log-dot')).toHaveClass('bg-red-500');
  });
  it('collapses to a 72px icon rail and remembers it', async () => {
    const { user } = renderSidebar();
    await user.click(await screen.findByRole('button', { name: 'Recolher menu' }));
    const aside = screen.getByRole('complementary');
    expect(aside).toHaveAttribute('data-collapsed', 'true');
    expect(aside).toHaveClass('w-[72px]');
    expect(screen.getByRole('button', { name: 'Expandir menu' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Explorador de XML' })).toBeNull();
    expect(localStorage.getItem('gx.sidebarCollapsed')).toBe('1');
  });
  it('expands and opens a group when its rail icon is clicked', async () => {
    const { user } = renderSidebar();
    await user.click(await screen.findByRole('button', { name: 'Recolher menu' }));
    await user.click(screen.getByRole('button', { name: 'Cadastros' }));
    expect(screen.getByRole('complementary')).toHaveAttribute('data-collapsed', 'false');
    expect(screen.getByRole('link', { name: 'Empresas' })).toBeInTheDocument();
  });
});
