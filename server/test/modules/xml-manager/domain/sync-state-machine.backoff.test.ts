import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, distEvent, plusMin } from '../../../support/sync-state.js';

describe('transition: backoff (108/109, unknown cStat, transport error)', () => {
  it.each([
    [0, 5, 1],
    [1, 10, 2],
    [3, 40, 4],
    [5, 60, 6],
  ])('108 with %i previous attempts backs off %i minutes', (attempts, minutes, next) => {
    const { state, effects } = transition(
      baseState({ backoffAttempts: attempts }),
      distEvent('108', null, null),
      NOW,
      SYNC_CFG,
    );
    expect([
      state.status,
      state.backoffUntil,
      state.backoffAttempts,
      state.resumeStatus,
      state.lastCStat,
    ]).toEqual(['BACKOFF', plusMin(minutes), next, 'ACTIVE', '108']);
    expect(effects).toEqual([]);
  });

  it('notifies SEFAZ_UNAVAILABLE when attempts reach exactly 3', () => {
    const { state, effects } = transition(
      baseState({ backoffAttempts: 2 }),
      distEvent('109', null, null),
      NOW,
      SYNC_CFG,
    );
    expect([state.backoffAttempts, state.backoffUntil]).toEqual([3, plusMin(20)]);
    expect(effects).toEqual([{ kind: 'NOTIFY', notification: 'SEFAZ_UNAVAILABLE' }]);
  });

  it('remembers WAITING_WINDOW as the resume status', () => {
    const { state } = transition(
      baseState({ status: 'WAITING_WINDOW', distNotBefore: plusMin(-1) }),
      distEvent('108', null, null),
      NOW,
      SYNC_CFG,
    );
    expect(state.resumeStatus).toBe('WAITING_WINDOW');
  });

  it('keeps the original resume status when already in BACKOFF', () => {
    const { state } = transition(
      baseState({ status: 'BACKOFF', resumeStatus: 'RECOVERING_GAPS', backoffAttempts: 1 }),
      distEvent('108', null, null),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.resumeStatus]).toEqual(['BACKOFF', 'RECOVERING_GAPS']);
  });

  it('treats an unknown cStat as backoff, never as a retry loop', () => {
    const { state } = transition(baseState(), distEvent('999', null, null), NOW, SYNC_CFG);
    expect([state.status, state.backoffUntil, state.lastCStat]).toEqual([
      'BACKOFF',
      plusMin(5),
      '999',
    ]);
  });

  it('treats a document-level rejection on distNSU as backoff', () => {
    const { state } = transition(baseState(), distEvent('217', null, null), NOW, SYNC_CFG);
    expect(state.status).toBe('BACKOFF');
  });

  it('TRANSPORT_ERROR backs off without touching NSUs or last cStat', () => {
    const before = baseState({ lastCStat: '138', maxNsu: 300 });
    const { state, effects } = transition(
      before,
      { kind: 'TRANSPORT_ERROR', message: 'ETIMEDOUT' },
      NOW,
      SYNC_CFG,
    );
    expect(state).toEqual({
      ...before,
      status: 'BACKOFF',
      backoffUntil: plusMin(5),
      backoffAttempts: 1,
      resumeStatus: 'ACTIVE',
    });
    expect(effects).toEqual([]);
  });

  it('TRANSPORT_ERROR during recovery resumes RECOVERING_GAPS later', () => {
    const { state } = transition(
      baseState({ status: 'RECOVERING_GAPS', recoveryTargetNsu: 10 }),
      { kind: 'TRANSPORT_ERROR', message: 'reset' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.resumeStatus, state.recoveryTargetNsu]).toEqual([
      'BACKOFF',
      'RECOVERING_GAPS',
      10,
    ]);
  });
});
