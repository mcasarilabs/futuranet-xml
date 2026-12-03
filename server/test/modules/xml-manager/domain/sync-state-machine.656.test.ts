import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, distEvent, plusMin } from '../../../support/sync-state.js';

const enqueues = (effects: { kind: string }[]) => effects.filter((e) => e.kind === 'ENQUEUE_GAP');

describe('transition — 656 without a usable ultNSU (Review Focus #2)', () => {
  it.each([
    ['ultNSU absent', null],
    ['ultNSU equal to localUltNsu', 5],
    ['ultNSU below localUltNsu', 3],
  ])('%s: locks for 65 min, enqueues nothing, keeps localUltNsu', (_label, ultNsu) => {
    const r = transition(
      baseState({ localUltNsu: 5 }),
      distEvent('656', ultNsu, null),
      NOW,
      SYNC_CFG,
    );
    expect(r.state.status).toBe('LOCKED_656');
    expect(r.state.lockedUntil).toEqual(plusMin(65));
    expect(r.state.localUltNsu).toBe(5);
    expect(r.state.recoveryTargetNsu).toBeNull();
    expect(enqueues(r.effects)).toEqual([]);
  });

  it('after the lock expires, resumes ACTIVE with localUltNsu still 5', () => {
    const locked = transition(
      baseState({ localUltNsu: 5 }),
      distEvent('656', 3, null),
      NOW,
      SYNC_CFG,
    ).state;
    const r = transition(locked, { kind: 'TICK' }, plusMin(65), SYNC_CFG);
    expect(r.state.status).toBe('ACTIVE');
    expect(r.state.localUltNsu).toBe(5);
  });

  it('ultNSU below localUltNsu keeps an existing recovery target untouched', () => {
    const r = transition(
      baseState({ localUltNsu: 5, recoveryTargetNsu: 20 }),
      distEvent('656', 3, null),
      NOW,
      SYNC_CFG,
    );
    expect(r.state.recoveryTargetNsu).toBe(20);
    expect(r.state.localUltNsu).toBe(5);
    expect(enqueues(r.effects)).toEqual([]);
  });
});

describe('transition — 656 with ultNSU above localUltNsu', () => {
  it('keeps the larger existing recoveryTargetNsu', () => {
    const r = transition(
      baseState({ localUltNsu: 5, recoveryTargetNsu: 20 }),
      distEvent('656', 15, null),
      NOW,
      SYNC_CFG,
    );
    expect(enqueues(r.effects)).toEqual([{ kind: 'ENQUEUE_GAP', fromNsu: 6, toNsu: 15 }]);
    expect(r.state.recoveryTargetNsu).toBe(20);
    expect(r.state.localUltNsu).toBe(5);
  });

  it('raises a smaller existing target to ultNSU', () => {
    const r = transition(
      baseState({ localUltNsu: 5, recoveryTargetNsu: 8 }),
      distEvent('656', 15, null),
      NOW,
      SYNC_CFG,
    );
    expect(enqueues(r.effects)).toEqual([{ kind: 'ENQUEUE_GAP', fromNsu: 6, toNsu: 15 }]);
    expect(r.state.recoveryTargetNsu).toBe(15);
  });
});
