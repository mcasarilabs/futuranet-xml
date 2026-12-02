import type { Clock } from '../../src/shared/clock.js';

/** Deterministic clock for tests. Default start: 2026-11-27T12:00:00.000Z. */
export class FakeClock implements Clock {
  private ms: number;

  constructor(start: Date = new Date('2026-11-27T12:00:00.000Z')) {
    this.ms = start.getTime();
  }

  now(): Date {
    return new Date(this.ms);
  }

  set(date: Date): void {
    this.ms = date.getTime();
  }

  advanceMs(ms: number): void {
    this.ms += ms;
  }

  advanceMinutes(min: number): void {
    this.advanceMs(min * 60_000);
  }
}
