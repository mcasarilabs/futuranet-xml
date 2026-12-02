import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, distEvent, plusMin } from '../../../support/sync-state.js';

describe('transition: DIST_RESPONSE 138/137 (Rules 1 and 2)', () => {
  it('138 with ultNSU < maxNSU stays ACTIVE, advances NSU and continues immediately', () => {
    const { state, effects } = transition(
      baseState({ backoffAttempts: 2 }),
      distEvent('138', 150, 300, 50),
      NOW,
      SYNC_CFG,
    );
    expect(state).toEqual(
      baseState({ localUltNsu: 150, maxNsu: 300, lastCStat: '138', lastXMotivo: 'motivo 138' }),
    );
    expect(effects).toEqual([{ kind: 'CONTINUE_DIST' }]);
  });

  it('138 with ultNSU == maxNSU opens the 65-minute window', () => {
    const { state, effects } = transition(
      baseState(),
      distEvent('138', 300, 300, 10),
      NOW,
      SYNC_CFG,
    );
    expect(state.status).toBe('WAITING_WINDOW');
    expect(state.distNotBefore).toEqual(plusMin(65));
    expect([state.localUltNsu, state.maxNsu]).toEqual([300, 300]);
    expect(effects).toEqual([]);
  });

  it('137 opens the 65-minute window and persists ultNSU/maxNSU', () => {
    const { state, effects } = transition(baseState(), distEvent('137', 120, 120), NOW, SYNC_CFG);
    expect([
      state.status,
      state.distNotBefore,
      state.localUltNsu,
      state.maxNsu,
      state.lastCStat,
    ]).toEqual(['WAITING_WINDOW', plusMin(65), 120, 120, '137']);
    expect(effects).toEqual([]);
  });

  it('137 without ultNSU/maxNSU keeps the stored values', () => {
    const { state } = transition(
      baseState({ maxNsu: 100 }),
      distEvent('137', null, null),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.localUltNsu, state.maxNsu]).toEqual(['WAITING_WINDOW', 100, 100]);
  });

  it('never moves localUltNsu backwards', () => {
    const { state } = transition(
      baseState({ localUltNsu: 100 }),
      distEvent('138', 90, 300),
      NOW,
      SYNC_CFG,
    );
    expect(state.localUltNsu).toBe(100);
  });

  it('uses the configured (stricter) window', () => {
    const { state } = transition(baseState(), distEvent('137', 100, 100), NOW, {
      ...SYNC_CFG,
      windowMinutes: 70,
    });
    expect(state.distNotBefore).toEqual(plusMin(70));
  });

  it('138 from an expired WAITING_WINDOW returns to ACTIVE and clears the window', () => {
    const { state, effects } = transition(
      baseState({ status: 'WAITING_WINDOW', distNotBefore: plusMin(-1) }),
      distEvent('138', 150, 300),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.distNotBefore]).toEqual(['ACTIVE', null]);
    expect(effects).toEqual([{ kind: 'CONTINUE_DIST' }]);
  });

  it('is pure: the input state is not mutated', () => {
    const input = baseState();
    transition(input, distEvent('138', 150, 300), NOW, SYNC_CFG);
    expect(input).toEqual(baseState());
  });
});
