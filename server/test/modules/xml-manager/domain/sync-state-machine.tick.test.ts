import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, plusMin } from '../../../support/sync-state.js';

const tick = { kind: 'TICK' } as const;

describe('transition: TICK', () => {
  it('expired LOCKED_656 with a recovery target goes to RECOVERING_GAPS', () => {
    const { state } = transition(
      baseState({ status: 'LOCKED_656', lockedUntil: NOW, recoveryTargetNsu: 10 }),
      tick,
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.lockedUntil, state.recoveryTargetNsu]).toEqual([
      'RECOVERING_GAPS',
      null,
      10,
    ]);
  });

  it('expired LOCKED_656 without target goes back to ACTIVE', () => {
    const { state } = transition(
      baseState({ status: 'LOCKED_656', lockedUntil: plusMin(-1) }),
      tick,
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.lockedUntil]).toEqual(['ACTIVE', null]);
  });

  it('LOCKED_656 still within the lock is unchanged', () => {
    const before = baseState({ status: 'LOCKED_656', lockedUntil: plusMin(1) });
    expect(transition(before, tick, NOW, SYNC_CFG)).toEqual({ state: before, effects: [] });
  });

  it('expired BACKOFF returns to its resume status and keeps the attempt counter', () => {
    const { state } = transition(
      baseState({
        status: 'BACKOFF',
        backoffUntil: plusMin(-1),
        resumeStatus: 'RECOVERING_GAPS',
        recoveryTargetNsu: 10,
        backoffAttempts: 2,
      }),
      tick,
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.resumeStatus, state.backoffUntil, state.backoffAttempts]).toEqual([
      'RECOVERING_GAPS',
      null,
      null,
      2,
    ]);
  });

  it('expired BACKOFF without resume status goes to ACTIVE', () => {
    expect(
      transition(baseState({ status: 'BACKOFF', backoffUntil: NOW }), tick, NOW, SYNC_CFG).state
        .status,
    ).toBe('ACTIVE');
  });

  it('BACKOFF not yet expired is unchanged', () => {
    const before = baseState({
      status: 'BACKOFF',
      backoffUntil: plusMin(2),
      resumeStatus: 'ACTIVE',
    });
    expect(transition(before, tick, NOW, SYNC_CFG).state).toEqual(before);
  });

  it('expired WAITING_WINDOW becomes ACTIVE', () => {
    const { state } = transition(
      baseState({ status: 'WAITING_WINDOW', distNotBefore: NOW }),
      tick,
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.distNotBefore]).toEqual(['ACTIVE', null]);
  });

  it('WAITING_WINDOW within the window is unchanged', () => {
    const before = baseState({ status: 'WAITING_WINDOW', distNotBefore: plusMin(64) });
    expect(transition(before, tick, NOW, SYNC_CFG).state).toEqual(before);
  });

  it.each(['ACTIVE', 'RECOVERING_GAPS', 'PAUSED_AUTH', 'DISABLED'] as const)(
    '%s is unchanged',
    (status) => {
      const before = baseState({ status });
      expect(transition(before, tick, NOW, SYNC_CFG)).toEqual({ state: before, effects: [] });
    },
  );

  it('PAUSED_AUDIT (GAP_TOO_LARGE) stays paused after the lock expires', () => {
    const before = baseState({
      status: 'PAUSED_AUDIT',
      pauseReason: 'GAP_TOO_LARGE',
      lockedUntil: plusMin(-5),
      recoveryTargetNsu: 6000,
    });
    expect(transition(before, tick, NOW, SYNC_CFG).state).toEqual(before);
  });
});

describe('transition: RECOVERY_COMPLETE', () => {
  it('advances local NSU to the target and goes ACTIVE', () => {
    const { state, effects } = transition(
      baseState({ status: 'RECOVERING_GAPS', localUltNsu: 4, recoveryTargetNsu: 10 }),
      { kind: 'RECOVERY_COMPLETE' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.localUltNsu, state.recoveryTargetNsu]).toEqual([
      'ACTIVE',
      10,
      null,
    ]);
    expect(effects).toEqual([]);
  });

  it('is ignored outside RECOVERING_GAPS', () => {
    const before = baseState({
      status: 'LOCKED_656',
      lockedUntil: plusMin(5),
      recoveryTargetNsu: 10,
    });
    expect(transition(before, { kind: 'RECOVERY_COMPLETE' }, NOW, SYNC_CFG).state).toEqual(before);
  });
});
