import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast';

function Probe() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast.show('Configuração salva.')}>
        ok
      </button>
      <button type="button" onClick={() => toast.show('Falha ao salvar.', 'error')}>
        erro
      </button>
    </>
  );
}
const renderProbe = () =>
  render(
    <ToastProvider>
      <Probe />
    </ToastProvider>,
  );

describe('Toast', () => {
  it('announces success messages politely', () => {
    renderProbe();
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    expect(screen.getByRole('status')).toHaveTextContent('Configuração salva.');
  });
  it('announces errors as alerts', () => {
    renderProbe();
    fireEvent.click(screen.getByRole('button', { name: 'erro' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar.');
  });
  it('dismisses automatically after 5 seconds', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    renderProbe();
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Configuração salva.')).toBeNull();
  });
  it('can be dismissed with the close button', () => {
    renderProbe();
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar notificação' }));
    expect(screen.queryByText('Configuração salva.')).toBeNull();
  });
});
