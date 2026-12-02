// server/test/shared/clock.test.ts
import { describe, expect, it } from 'vitest';
import { systemClock } from '../../src/shared/clock.js';
import { FakeClock } from '../support/fake-clock.js';

describe('systemClock', () => {
  it('returns the current wall-clock time', () => {
    const before = Date.now();
    const now = systemClock.now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now - before).toBeLessThan(1000);
  });
});

describe('FakeClock', () => {
  it('starts at 2026-11-27T12:00:00.000Z by default', () => {
    expect(new FakeClock().now().toISOString()).toBe('2026-11-27T12:00:00.000Z');
  });

  it('starts at the given date', () => {
    expect(new FakeClock(new Date('2026-01-01T00:00:00.000Z')).now().toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('advances by minutes and by milliseconds', () => {
    const clock = new FakeClock();
    clock.advanceMinutes(65);
    expect(clock.now().toISOString()).toBe('2026-11-27T13:05:00.000Z');
    clock.advanceMs(1500);
    expect(clock.now().toISOString()).toBe('2026-11-27T13:05:01.500Z');
  });

  it('sets an absolute date', () => {
    const clock = new FakeClock();
    clock.set(new Date('2027-03-01T08:30:00.000Z'));
    expect(clock.now().toISOString()).toBe('2027-03-01T08:30:00.000Z');
  });

  it('returns a copy so callers cannot mutate its time', () => {
    const clock = new FakeClock();
    clock.now().setUTCFullYear(2000);
    expect(clock.now().toISOString()).toBe('2026-11-27T12:00:00.000Z');
  });
});
