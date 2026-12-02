// server/test/modules/xml-manager/domain/backoff.test.ts
import { describe, expect, it } from 'vitest';
import { backoffDelayMs } from '../../../../src/modules/xml-manager/domain/backoff.js';

const MIN = 60_000;

describe('backoffDelayMs', () => {
  it.each([
    [0, 5],
    [1, 10],
    [2, 20],
    [3, 40],
    [4, 60],
    [5, 60],
    [50, 60],
    [2000, 60],
  ])('attempt %d waits %d minutes', (attempts, minutes) => {
    expect(backoffDelayMs(attempts)).toBe(minutes * MIN);
  });

  it.each([-1, 1.5])('rejects attempts=%d with RangeError', (attempts) => {
    expect(() => backoffDelayMs(attempts)).toThrow(RangeError);
  });
});
