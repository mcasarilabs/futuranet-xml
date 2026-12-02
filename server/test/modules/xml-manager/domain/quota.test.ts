// server/test/modules/xml-manager/domain/quota.test.ts
import { describe, expect, it } from 'vitest';
import { decideQuota } from '../../../../src/modules/xml-manager/domain/quota.js';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const series = (count: number, oldestMinutesAgo: number) =>
  Array.from({ length: count }, (_, i) => minutesAgo(oldestMinutesAgo - i));

describe('decideQuota', () => {
  it('allows when nothing was sent', () => {
    expect(decideQuota([], 18, NOW)).toEqual({ allowed: true, used: 0, limit: 18, retryAt: null });
  });

  it('allows the 18th point query (17 used)', () => {
    expect(decideQuota(series(17, 50), 18, NOW)).toEqual({
      allowed: true,
      used: 17,
      limit: 18,
      retryAt: null,
    });
  });

  it('blocks the 19th point query; retryAt = oldest + 60 min', () => {
    expect(decideQuota(series(18, 50), 18, NOW)).toEqual({
      allowed: false,
      used: 18,
      limit: 18,
      retryAt: new Date('2026-11-27T12:10:00.000Z'),
    });
  });

  it('excludes a request started exactly 60 minutes ago and includes one 59:59.999 ago', () => {
    const exactly60 = [minutesAgo(60), ...series(17, 30)];
    expect(decideQuota(exactly60, 18, NOW).used).toBe(17);
    const justInside = [new Date(minutesAgo(60).getTime() + 1), ...series(17, 30)];
    expect(decideQuota(justInside, 18, NOW).used).toBe(18);
  });

  it('does not depend on input order', () => {
    const shuffled = series(18, 50).reverse();
    expect(decideQuota(shuffled, 18, NOW).retryAt).toEqual(new Date('2026-11-27T12:10:00.000Z'));
  });

  it('applies the recovery limit of 15', () => {
    const d = decideQuota(series(15, 40), 15, NOW);
    expect(d.allowed).toBe(false);
    expect(d.retryAt).toEqual(new Date('2026-11-27T12:20:00.000Z'));
  });

  it('when over the limit, retryAt is when usage drops below the limit', () => {
    const d = decideQuota(series(20, 59), 18, NOW);
    expect(d.used).toBe(20);
    expect(d.retryAt).toEqual(new Date('2026-11-27T12:03:00.000Z'));
  });
});
