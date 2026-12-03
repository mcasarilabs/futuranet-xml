import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DailyCaptureChart, toChartData } from './DailyCaptureChart';
import { makeDashboard } from '../../../test/fixtures';

describe('DailyCaptureChart', () => {
  it('maps the daily series to chart rows labelled by day', () => {
    expect(toChartData(makeDashboard().daily)).toEqual([
      { label: '01', fullNfe: 40, summariesAndEvents: 20, total: 60 },
      { label: '02', fullNfe: 35, summariesAndEvents: 25, total: 60 },
    ]);
  });
  it('renders a titled card with legend and an accessible summary', () => {
    render(<DailyCaptureChart series={makeDashboard().daily} />);
    expect(screen.getByRole('region', { name: 'Volume de Captura Diária' })).toBeInTheDocument();
    expect(
      screen.getByRole('figure', { name: '120 documentos capturados no período' }),
    ).toBeInTheDocument();
    expect(screen.getByText('NF-e completa')).toBeInTheDocument();
    expect(screen.getByText('Resumos e eventos')).toBeInTheDocument();
  });
  it('shows an empty message when nothing was captured', () => {
    render(<DailyCaptureChart series={[{ day: '2026-11-01', procNfe: 0, others: 0 }]} />);
    expect(screen.getByText('Nenhum documento capturado no período.')).toBeInTheDocument();
    expect(screen.queryByRole('figure')).toBeNull();
  });
});
