import { describe, expect, it } from 'vitest';
import {
  InvalidTransitionError,
  transition,
} from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, plusMin } from '../../../support/sync-state.js';

const tooLarge = baseState({
  status: 'PAUSED_AUDIT',
  pauseReason: 'GAP_TOO_LARGE',
  localUltNsu: 0,
  recoveryTargetNsu: 6000,
  lockedUntil: plusMin(30),
});

describe('transition: ADMIN_RESUME', () => {
  it('resumes PAUSED_AUTH to ACTIVE and resets backoff attempts', () => {
    const { state } = transition(
      baseState({ status: 'PAUSED_AUTH', pauseReason: 'CERT_ERROR_593', backoffAttempts: 3 }),
      { kind: 'ADMIN_RESUME' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.pauseReason, state.backoffAttempts, state.localUltNsu]).toEqual([
      'ACTIVE',
      null,
      0,
      100,
    ]);
  });

  it('resumes into RECOVERING_GAPS when a recovery target exists', () => {
    const { state } = transition(
      baseState({
        status: 'PAUSED_AUDIT',
        pauseReason: 'REQUEST_INVALID_404',
        recoveryTargetNsu: 10,
      }),
      { kind: 'ADMIN_RESUME' },
      NOW,
      SYNC_CFG,
    );
    expect(state.status).toBe('RECOVERING_GAPS');
  });

  it('resumes into LOCKED_656 while a SEFAZ lock is still running', () => {
    const { state } = transition(
      baseState({ status: 'PAUSED_AUDIT', pauseReason: 'AUDIT_589', lockedUntil: plusMin(10) }),
      { kind: 'ADMIN_RESUME' },
      NOW,
      SYNC_CFG,
    );
    expect(state.status).toBe('LOCKED_656');
  });

  it('refuses GAP_TOO_LARGE (would silently skip the gap)', () => {
    expect(() => transition(tooLarge, { kind: 'ADMIN_RESUME' }, NOW, SYNC_CFG)).toThrow(
      InvalidTransitionError,
    );
  });

  it('refuses a company that is not paused', () => {
    expect(() => transition(baseState(), { kind: 'ADMIN_RESUME' }, NOW, SYNC_CFG)).toThrow(
      'invalid transition ADMIN_RESUME from ACTIVE',
    );
  });
});

describe('transition: ADMIN_RESYNC', () => {
  it('sets local NSU, clears the target and discards pending items up to it', () => {
    const { state, effects } = transition(
      baseState({
        status: 'PAUSED_AUDIT',
        pauseReason: 'AUDIT_589',
        recoveryTargetNsu: 600,
        maxNsu: 900,
      }),
      { kind: 'ADMIN_RESYNC', ultNsu: 500 },
      NOW,
      SYNC_CFG,
    );
    expect([
      state.status,
      state.localUltNsu,
      state.recoveryTargetNsu,
      state.pauseReason,
      state.maxNsu,
    ]).toEqual(['ACTIVE', 500, null, null, 900]);
    expect(effects).toEqual([{ kind: 'DISCARD_PENDING_UP_TO', nsu: 500 }]);
  });

  it('skipping a too-large gap keeps the running lock', () => {
    const { state } = transition(tooLarge, { kind: 'ADMIN_RESYNC', ultNsu: 6000 }, NOW, SYNC_CFG);
    expect([state.status, state.localUltNsu, state.recoveryTargetNsu, state.lockedUntil]).toEqual([
      'LOCKED_656',
      6000,
      null,
      plusMin(30),
    ]);
  });

  it('is allowed only from PAUSED_AUDIT', () => {
    expect(() =>
      transition(
        baseState({ status: 'PAUSED_AUTH' }),
        { kind: 'ADMIN_RESYNC', ultNsu: 1 },
        NOW,
        SYNC_CFG,
      ),
    ).toThrow(InvalidTransitionError);
  });
});

describe('transition: ADMIN_ACCEPT_LARGE_GAP', () => {
  it('enqueues the stored gap and stays locked while the lock runs', () => {
    const { state, effects } = transition(
      tooLarge,
      { kind: 'ADMIN_ACCEPT_LARGE_GAP' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.pauseReason, state.recoveryTargetNsu]).toEqual([
      'LOCKED_656',
      null,
      6000,
    ]);
    expect(effects).toEqual([{ kind: 'ENQUEUE_GAP', fromNsu: 1, toNsu: 6000 }]);
  });

  it('goes straight to RECOVERING_GAPS after the lock', () => {
    const { state } = transition(
      { ...tooLarge, lockedUntil: plusMin(-1) },
      { kind: 'ADMIN_ACCEPT_LARGE_GAP' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.lockedUntil]).toEqual(['RECOVERING_GAPS', null]);
  });

  it('is refused for other pause reasons', () => {
    expect(() =>
      transition(
        baseState({ status: 'PAUSED_AUDIT', pauseReason: 'AUDIT_589' }),
        { kind: 'ADMIN_ACCEPT_LARGE_GAP' },
        NOW,
        SYNC_CFG,
      ),
    ).toThrow(InvalidTransitionError);
  });
});
