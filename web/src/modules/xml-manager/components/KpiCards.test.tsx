import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KpiCards } from './KpiCards';
import { makeDashboard, NOW } from '../../../test/fixtures';

const d = makeDashboard();
const card = (name: string) => screen.getByRole('region', { name });

describe('KpiCards', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('renders the four KPI cards', () => {
    render(<KpiCards kpis={d.kpis} daily={d.daily} />);
    for (const name of [
      'XMLs Recebidos',
      'Valor Total Movimentado',
      'Fila de Recuperação',
      'Sincronização SEFAZ',
    ]) {
      expect(card(name)).toBeInTheDocument();
    }
  });
  it('shows the received count with a green or red change chip', () => {
    const { rerender } = render(<KpiCards kpis={d.kpis} daily={d.daily} />);
    expect(within(card('XMLs Recebidos')).getByText('14.820')).toBeInTheDocument();
    expect(within(card('XMLs Recebidos')).getByText('+8,4% este mês')).toHaveClass(
      'bg-status-success-bg',
    );
    rerender(
      <KpiCards
        kpis={{ ...d.kpis, received: { ...d.kpis.received, changePct: -2 } }}
        daily={d.daily}
      />,
    );
    expect(within(card('XMLs Recebidos')).getByText('-2,0% este mês')).toHaveClass(
      'bg-status-danger-bg',
    );
  });
  it('shows the total value of NF-e', () => {
    render(<KpiCards kpis={d.kpis} daily={d.daily} />);
    expect(
      within(card('Valor Total Movimentado')).getByText('R$ 4.285.910,00'),
    ).toBeInTheDocument();
    expect(within(card('Valor Total Movimentado')).getByText('NF-e')).toBeInTheDocument();
  });
  it('shows pending recovery items', () => {
    const { rerender } = render(<KpiCards kpis={d.kpis} daily={d.daily} />);
    expect(within(card('Fila de Recuperação')).getByText('12 pendentes')).toHaveClass(
      'bg-status-warning-bg',
    );
    expect(
      within(card('Fila de Recuperação')).getByText('Reprocessamento automático ativo'),
    ).toBeInTheDocument();
    rerender(<KpiCards kpis={{ ...d.kpis, recoveryPending: 0 }} daily={d.daily} />);
    expect(within(card('Fila de Recuperação')).getByText('0 pendentes')).toBeInTheDocument();
    expect(within(card('Fila de Recuperação')).getByText('Nenhuma lacuna')).toBeInTheDocument();
  });
  it('shows the 24h SEFAZ success rate and the last read', () => {
    const { rerender } = render(<KpiCards kpis={d.kpis} daily={d.daily} />);
    expect(within(card('Sincronização SEFAZ')).getByText('99,98%')).toBeInTheDocument();
    expect(
      within(card('Sincronização SEFAZ')).getByText('Última leitura há 2 min'),
    ).toBeInTheDocument();
    rerender(
      <KpiCards
        kpis={{
          ...d.kpis,
          sefaz: { ...d.kpis.sefaz, successRate24h: null, lastCompletedAt: null },
        }}
        daily={d.daily}
      />,
    );
    expect(within(card('Sincronização SEFAZ')).getByText('—')).toBeInTheDocument();
    expect(
      within(card('Sincronização SEFAZ')).getByText('Nenhuma leitura nas últimas 24 h'),
    ).toBeInTheDocument();
  });
});
