import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card';

describe('Card', () => {
  it('renders a region named by its title, with an action slot', () => {
    render(
      <Card title="Consulta Rápida por Chave" action={<a href="/x">Ver todos</a>}>
        conteúdo
      </Card>,
    );
    const region = screen.getByRole('region', { name: 'Consulta Rápida por Chave' });
    expect(region).toHaveClass('bg-card', 'border-card-border', 'rounded-card', 'shadow-card');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Consulta Rápida por Chave' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver todos' })).toBeInTheDocument();
  });
  it('renders no region without a title', () => {
    render(<Card>conteúdo</Card>);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
  });
});
