import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders title, description and action', () => {
    render(
      <EmptyState
        title="Nenhum documento"
        description="Ajuste os filtros."
        action={<button type="button">Limpar filtros</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Nenhum documento' })).toBeInTheDocument();
    expect(screen.getByText('Ajuste os filtros.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument();
  });
});
