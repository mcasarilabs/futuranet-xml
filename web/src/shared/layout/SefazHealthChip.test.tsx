import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SefazHealthChip } from './SefazHealthChip';
import type { SefazHealth } from '../api/types';

describe('SefazHealthChip', () => {
  it.each([
    ['OPERATIONAL', 'SEFAZ Nacional • Operacional', 'bg-emerald-500'],
    ['UNSTABLE', 'SEFAZ Nacional • Instável', 'bg-amber-500'],
    ['UNAVAILABLE', 'SEFAZ Nacional • Indisponível', 'bg-red-500'],
    [null, 'SEFAZ Nacional • Sem leituras', 'bg-slate-400'],
  ])('health %s reads "%s"', (health, text, dotClass) => {
    render(<SefazHealthChip health={health as SefazHealth | null} />);
    expect(screen.getByRole('status')).toHaveTextContent(text);
    expect(screen.getByTestId('sefaz-health-dot')).toHaveClass(dotClass);
  });
});
