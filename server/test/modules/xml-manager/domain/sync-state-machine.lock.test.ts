import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, distEvent, plusMin } from '../../../support/sync-state.js';

describe('transition: DIST_RESPONSE 656 (Rule 3, design §7)', () => {
  it('locks 65 minutes and enqueues L+1..S when S > L', () => {
    const { state, effects } = transition(
      baseState({ localUltNsu: 4 }),
      distEvent('656', 10, 12),
      NOW,
      SYNC_CFG,
    );
    expect([
      state.status,
      state.lockedUntil,
      state.recoveryTargetNsu,
      state.localUltNsu,
      state.maxNsu,
      state.lastCStat,
    ]).toEqual(['LOCKED_656', plusMin(65), 10, 4, 12, '656']);
    expect(effects).toEqual([{ kind: 'ENQUEUE_GAP', fromNsu: 5, toNsu: 10 }]);
  });

  it('keeps the larger recovery target', () => {
    const { state } = transition(
      baseState({ localUltNsu: 4, recoveryTargetNsu: 20 }),
      distEvent('656', 10, 12),
      NOW,
      SYNC_CFG,
    );
    expect(state.recoveryTargetNsu).toBe(20);
  });

  it('locks only when ultNSU is absent', () => {
    const { state, effects } = transition(
      baseState({ localUltNsu: 4 }),
      distEvent('656', null, null),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.lockedUntil, state.recoveryTargetNsu, state.localUltNsu]).toEqual([
      'LOCKED_656',
      plusMin(65),
      null,
      4,
    ]);
    expect(effects).toEqual([]);
  });

  it('locks only when ultNSU <= local, never moving local backwards', () => {
    const { state, effects } = transition(
      baseState({ localUltNsu: 4 }),
      distEvent('656', 3, 3),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.localUltNsu]).toEqual(['LOCKED_656', 4]);
    expect(effects).toEqual([]);
  });

  it('enqueues a gap of exactly MAX_GAP_ENQUEUE', () => {
    const { state, effects } = transition(
      baseState({ localUltNsu: 0 }),
      distEvent('656', 5000, 5000),
      NOW,
      SYNC_CFG,
    );
    expect(state.status).toBe('LOCKED_656');
    expect(effects).toEqual([{ kind: 'ENQUEUE_GAP', fromNsu: 1, toNsu: 5000 }]);
  });

  it('pauses for audit when the gap is larger than MAX_GAP_ENQUEUE, keeping the lock', () => {
    const { state, effects } = transition(
      baseState({ localUltNsu: 0 }),
      distEvent('656', 6000, 6000),
      NOW,
      SYNC_CFG,
    );
    expect([
      state.status,
      state.pauseReason,
      state.recoveryTargetNsu,
      state.lockedUntil,
      state.localUltNsu,
    ]).toEqual(['PAUSED_AUDIT', 'GAP_TOO_LARGE', 6000, plusMin(65), 0]);
    expect(effects).toEqual([
      {
        kind: 'NOTIFY',
        notification: 'SYNC_GAP_TOO_LARGE',
        params: { fromNsu: 1, toNsu: 6000, count: 6000 },
      },
    ]);
  });

  it('uses the configured (stricter) lock duration', () => {
    const { state } = transition(baseState(), distEvent('656', null, null), NOW, {
      ...SYNC_CFG,
      lockMinutes: 90,
    });
    expect(state.lockedUntil).toEqual(plusMin(90));
  });
});
