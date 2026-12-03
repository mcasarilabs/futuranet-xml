import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Input, Select } from './Input';

describe('Input', () => {
  it('associates the label with the field', async () => {
    render(<Input label="E-mail" type="email" />);
    await userEvent.setup().type(screen.getByLabelText('E-mail'), 'marina@empresa.com.br');
    expect(screen.getByLabelText('E-mail')).toHaveValue('marina@empresa.com.br');
  });
  it('marks the field invalid and describes it with the error', () => {
    render(<Input label="E-mail" error="Informe o e-mail." />);
    const field = screen.getByLabelText('E-mail');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('Informe o e-mail.');
  });
  it('describes the field with a hint when there is no error', () => {
    render(<Input label="Último NSU já recebido" hint="Copie do sistema anterior." />);
    const field = screen.getByLabelText('Último NSU já recebido');
    expect(field).toHaveAttribute('aria-invalid', 'false');
    expect(field).toHaveAccessibleDescription('Copie do sistema anterior.');
  });
});

describe('Select', () => {
  it('renders labelled options and reports changes', async () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Ambiente"
        value="1"
        onChange={onChange}
        options={[
          { value: '1', label: 'Produção' },
          { value: '2', label: 'Homologação' },
        ]}
      />,
    );
    await userEvent.setup().selectOptions(screen.getByLabelText('Ambiente'), 'Homologação');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('option', { name: 'Produção' })).toBeInTheDocument();
  });
});
