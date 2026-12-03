import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('is a type=button primary button by default', () => {
    render(<Button>Importar XML</Button>);
    const button = screen.getByRole('button', { name: 'Importar XML' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('bg-primary', 'hover:bg-primary-hover', 'text-white');
  });
  it('supports secondary and ghost variants', () => {
    render(
      <>
        <Button variant="secondary">Filtrar</Button>
        <Button variant="ghost">Fechar</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Filtrar' })).toHaveClass(
      'bg-card',
      'border-card-border',
    );
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveClass('bg-transparent');
  });
  it('is disabled and busy while loading', () => {
    render(<Button loading>Salvar</Button>);
    const button = screen.getByRole('button', { name: 'Salvar' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });
});
