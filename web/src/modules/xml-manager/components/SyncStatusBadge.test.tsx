import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SyncStatusBadge } from './SyncStatusBadge';
import { makeSyncState, NOW } from '../../../test/fixtures';

describe('SyncStatusBadge', () => {
  it('ticks the countdown every second', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    render(
      <SyncStatusBadge
        state={makeSyncState({
          status: 'LOCKED_656',
          lockedUntil: new Date(NOW.getTime() + 61_000).toISOString(),
        })}
      />,
    );
    expect(screen.getByText('Bloqueado (656) • 01:01')).toHaveClass('bg-status-danger-bg');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Bloqueado (656) • 01:00')).toBeInTheDocument();
  });
});
