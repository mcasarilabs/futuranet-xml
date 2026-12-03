import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge, type BadgeVariant } from './Badge';

describe('Badge', () => {
  it.each([
    ['success', 'bg-status-success-bg', 'text-status-success-fg'],
    ['warning', 'bg-status-warning-bg', 'text-status-warning-fg'],
    ['danger', 'bg-status-danger-bg', 'text-status-danger-fg'],
    ['info', 'bg-status-info-bg', 'text-status-info-fg'],
    ['neutral', 'bg-status-neutral-bg', 'text-status-neutral-fg'],
  ])('variant %s uses the status tokens', (variant, bg, fg) => {
    render(<Badge variant={variant as BadgeVariant}>Autorizada</Badge>);
    expect(screen.getByText('Autorizada')).toHaveClass(bg, fg);
  });
  it('renders a decorative dot when asked', () => {
    const { container } = render(
      <Badge variant="success" dot>
        Operacional
      </Badge>,
    );
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});
