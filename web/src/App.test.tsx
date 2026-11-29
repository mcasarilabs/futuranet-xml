import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App (baseline)', () => {
  it('shows the product name', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'GestorXML' })).toBeInTheDocument();
  });

  it('shows the pt-BR ready message', () => {
    render(<App />);
    expect(screen.getByText('Ambiente pronto para desenvolvimento.')).toBeInTheDocument();
  });
});
