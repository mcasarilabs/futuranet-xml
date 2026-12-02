// server/test/modules/xml-manager/domain/gap.test.ts
import { describe, expect, it } from 'vitest';
import { planGap } from '../../../../src/modules/xml-manager/domain/gap.js';

describe('planGap', () => {
  it('returns NONE when SEFAZ sent no ultNSU (656 without ultNSU)', () => {
    expect(planGap(100, null, 5000)).toEqual({ kind: 'NONE' });
  });

  it('returns NONE when ultNSU equals local', () => {
    expect(planGap(100, 100, 5000)).toEqual({ kind: 'NONE' });
  });

  it('returns NONE when ultNSU is below local (never moves backwards)', () => {
    expect(planGap(100, 90, 5000)).toEqual({ kind: 'NONE' });
  });

  it('enqueues L+1..S for the 656 fixture (local 0, ultNSU 10)', () => {
    expect(planGap(0, 10, 5000)).toEqual({ kind: 'ENQUEUE', fromNsu: 1, toNsu: 10 });
  });

  it('enqueues a gap of exactly MAX_GAP_ENQUEUE (5000)', () => {
    expect(planGap(100, 5100, 5000)).toEqual({ kind: 'ENQUEUE', fromNsu: 101, toNsu: 5100 });
  });

  it('returns TOO_LARGE above MAX_GAP_ENQUEUE', () => {
    expect(planGap(100, 5101, 5000)).toEqual({ kind: 'TOO_LARGE', fromNsu: 101, toNsu: 5101 });
  });
});
