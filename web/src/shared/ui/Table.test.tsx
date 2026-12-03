import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination, Table, type TableColumn } from './Table';

interface Row {
  id: string;
  name: string;
  value: string;
}
const columns: TableColumn<Row>[] = [
  { key: 'name', header: 'Emitente', render: (r) => r.name },
  { key: 'value', header: 'Valor', render: (r) => r.value, align: 'right' },
];

describe('Table', () => {
  it('renders a captioned table with headers and cells', () => {
    render(
      <Table
        caption="Últimos XMLs"
        columns={columns}
        rows={[{ id: '1', name: 'Distribuidora Sul Ltda', value: 'R$ 48.320,00' }]}
        rowKey={(r) => r.id}
      />,
    );
    expect(screen.getByRole('table', { name: 'Últimos XMLs' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Emitente' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Distribuidora Sul Ltda' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'R$ 48.320,00' })).toHaveClass('text-right');
  });
  it('shows the default empty message in a full-width cell', () => {
    render(<Table caption="Últimos XMLs" columns={columns} rows={[]} rowKey={(r) => r.id} />);
    expect(screen.getByRole('cell', { name: 'Nenhum registro encontrado.' })).toHaveAttribute(
      'colspan',
      '2',
    );
  });
});

describe('Pagination', () => {
  it('shows the current page and navigates', async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();
    render(<Pagination page={2} pageSize={25} total={60} onPageChange={onPageChange} />);
    expect(screen.getByText('Página 2 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    await user.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
  });
  it('disables the buttons at the bounds', () => {
    const { rerender } = render(
      <Pagination page={1} pageSize={25} total={60} onPageChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    rerender(<Pagination page={3} pageSize={25} total={60} onPageChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  });
  it('renders nothing for a single page', () => {
    const { container } = render(
      <Pagination page={1} pageSize={25} total={10} onPageChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
