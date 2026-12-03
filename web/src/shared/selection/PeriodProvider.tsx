import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { formatMonthLabel } from '../format';

interface PeriodValue {
  year: number;
  month: number;
  /** yyyy-MM-01 */
  from: string;
  /** Last day of the month, yyyy-MM-dd. */
  to: string;
  label: string;
  /** yyyy-MM */
  value: string;
  options: { value: string; label: string }[];
  setPeriod(year: number, month: number): void;
}

const PeriodContext = createContext<PeriodValue | null>(null);

const pad = (n: number) => String(n).padStart(2, '0');

function currentMonthSaoPaulo(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month') };
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(currentMonthSaoPaulo);
  const [selected, setSelected] = useState(initial);

  const options = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const index = initial.year * 12 + (initial.month - 1) - i;
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      out.push({ value: `${year}-${pad(month)}`, label: formatMonthLabel(year, month) });
    }
    return out;
  }, [initial]);

  const value = useMemo<PeriodValue>(() => {
    const { year, month } = selected;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      year,
      month,
      from: `${year}-${pad(month)}-01`,
      to: `${year}-${pad(month)}-${pad(lastDay)}`,
      label: formatMonthLabel(year, month),
      value: `${year}-${pad(month)}`,
      options,
      setPeriod: (y, m) => setSelected({ year: y, month: m }),
    };
  }, [selected, options]);

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod(): PeriodValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error('usePeriod must be used inside PeriodProvider');
  return ctx;
}
