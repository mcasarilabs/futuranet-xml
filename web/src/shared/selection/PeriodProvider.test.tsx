import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodProvider, usePeriod } from './PeriodProvider';

function Probe() {
  const p = usePeriod();
  return (
    <div>
      <p data-testid="period">{`${p.label}|${p.from}|${p.to}|${p.value}`}</p>
      <p data-testid="options">{p.options.map((o) => `${o.value}=${o.label}`).join(';')}</p>
      <button type="button" onClick={() => p.setPeriod(2026, 2)}>
        fev
      </button>
    </div>
  );
}

describe('PeriodProvider', () => {
  beforeEach(() => {
    // 2026-12-01 02:00 UTC is still 30/11/2026 23:00 in São Paulo
    vi.useFakeTimers({ now: new Date('2026-12-01T02:00:00.000Z'), toFake: ['Date'] });
  });
  it('defaults to the current month in America/Sao_Paulo', () => {
    render(
      <PeriodProvider>
        <Probe />
      </PeriodProvider>,
    );
    expect(screen.getByTestId('period')).toHaveTextContent(
      'Novembro 2026|2026-11-01|2026-11-30|2026-11',
    );
  });
  it('changes the period', async () => {
    render(
      <PeriodProvider>
        <Probe />
      </PeriodProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'fev' }));
    expect(screen.getByTestId('period')).toHaveTextContent(
      'Fevereiro 2026|2026-02-01|2026-02-28|2026-02',
    );
  });
  it('offers the current month and the 11 previous ones', () => {
    render(
      <PeriodProvider>
        <Probe />
      </PeriodProvider>,
    );
    const options = screen.getByTestId('options').textContent?.split(';') ?? [];
    expect(options).toHaveLength(12);
    expect(options[0]).toBe('2026-11=Novembro 2026');
    expect(options[11]).toBe('2025-12=Dezembro 2025');
  });
});
