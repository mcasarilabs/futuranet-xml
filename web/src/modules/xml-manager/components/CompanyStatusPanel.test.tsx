import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanyStatusPanel } from './CompanyStatusPanel';
import { makeCompanyRow, NOW } from '../../../test/fixtures';
import type { DashboardEvent } from '../../../shared/api/types';

const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const ev = (when: string, queryType: DashboardEvent['queryType']): DashboardEvent => ({
  at: when,
  companyId: 'c-matriz',
  queryType,
  origin: 'SCHEDULER',
  cStat: '138',
});
const filial = makeCompanyRow({
  companyId: 'c-filial',
  cnpj: '12345678000276',
  isHeadOffice: false,
  tradeName: 'Santos',
  status: 'RECOVERING_GAPS',
  recovery: { done: 2, total: 5 },
  lastSuccessAt: null,
});
const locked = makeCompanyRow({ status: 'LOCKED_656', lockedUntil: at((58 * 60 + 40) * 1000) });

describe('CompanyStatusPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
  });

  it('shows an active CNPJ with its last sync time', () => {
    render(
      <CompanyStatusPanel
        rows={[makeCompanyRow()]}
        events={[]}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('region', { name: 'Status Fila & SEFAZ' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Matriz • Ativo • sincronizado 11:42' }),
    ).toBeInTheDocument();
  });
  it('shows recovery progress', () => {
    render(<CompanyStatusPanel rows={[filial]} events={[]} selectedId={null} onSelect={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Filial Santos • Recuperando lacunas • 2 / 5 NSUs' }),
    ).toBeInTheDocument();
  });
  it('ticks the 656 lock countdown client-side', () => {
    render(<CompanyStatusPanel rows={[locked]} events={[]} selectedId={null} onSelect={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Matriz • Bloqueado (656) • 58:40' }),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(
      screen.getByRole('button', { name: 'Matriz • Bloqueado (656) • 58:39' }),
    ).toBeInTheDocument();
  });
  it('lists at most the three latest system events', () => {
    const events = [
      ev('2026-11-29T14:40:00.000Z', 'EVENT_CIENCIA'),
      ev('2026-11-29T14:30:00.000Z', 'DIST_NSU'),
      ev('2026-11-29T13:00:00.000Z', 'CONS_NSU'),
      ev('2026-11-29T11:00:00.000Z', 'CONS_CH_NFE'),
    ];
    render(<CompanyStatusPanel rows={[]} events={events} selectedId={null} onSelect={vi.fn()} />);
    expect(screen.getByText('Manifestação de ciência • 11:40')).toBeInTheDocument();
    expect(screen.getByText('Recuperação de lacunas • 10:00')).toBeInTheDocument();
    expect(screen.queryByText('Consulta por chave • 08:00')).toBeNull();
  });
  it('selects a CNPJ row and reflects it in aria-expanded', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <CompanyStatusPanel
        rows={[makeCompanyRow()]}
        events={[]}
        selectedId={null}
        onSelect={onSelect}
      />,
    );
    const row = screen.getByRole('button', { name: 'Matriz • Ativo • sincronizado 11:42' });
    expect(row).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith('c-matriz');
    rerender(
      <CompanyStatusPanel
        rows={[makeCompanyRow()]}
        events={[]}
        selectedId="c-matriz"
        onSelect={onSelect}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Matriz • Ativo • sincronizado 11:42' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });
  it('shows an empty message without companies', () => {
    render(<CompanyStatusPanel rows={[]} events={[]} selectedId={null} onSelect={vi.fn()} />);
    expect(screen.getByText('Nenhum CNPJ cadastrado.')).toBeInTheDocument();
  });
});
