import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './Switch';

describe('Switch', () => {
  it('is a labelled switch that reports the next value', async () => {
    const onChange = vi.fn();
    render(
      <Switch
        label="Ciência manual"
        description="Explicação"
        checked={false}
        onChange={onChange}
      />,
    );
    const sw = screen.getByRole('switch', { name: 'Ciência manual' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(sw).toHaveAccessibleDescription('Explicação');
    await userEvent.setup().click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it('does nothing when disabled', async () => {
    const onChange = vi.fn();
    render(<Switch label="Ciência manual" checked onChange={onChange} disabled />);
    const sw = screen.getByRole('switch', { name: 'Ciência manual' });
    expect(sw).toBeDisabled();
    await userEvent.setup().click(sw);
    expect(onChange).not.toHaveBeenCalled();
  });
});
