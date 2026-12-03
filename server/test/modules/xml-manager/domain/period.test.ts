import { describe, expect, it } from 'vitest';
import {
  currentMonthSaoPaulo,
  dayRangeSaoPaulo,
  daysInRange,
  isValidPeriod,
  toSaoPauloDay,
} from '../../../../src/modules/xml-manager/domain/period.js';

describe('period helpers', () => {
  it('converts São Paulo days to a UTC half-open range', () => {
    expect(dayRangeSaoPaulo('2026-11-01', '2026-11-30')).toEqual({
      from: new Date('2026-11-01T03:00:00.000Z'),
      to: new Date('2026-12-01T03:00:00.000Z'),
    });
  });
  it('current month uses the São Paulo calendar day', () => {
    expect(currentMonthSaoPaulo(new Date('2026-12-01T02:30:00Z'))).toEqual({
      fromDay: '2026-11-01',
      toDay: '2026-11-30',
    });
    expect(currentMonthSaoPaulo(new Date('2026-02-10T12:00:00Z'))).toEqual({
      fromDay: '2026-02-01',
      toDay: '2026-02-28',
    });
  });
  it('lists days and validates periods', () => {
    expect(daysInRange('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(isValidPeriod('2026-11-30', '2026-11-01')).toBe(false);
    expect(isValidPeriod('2025-01-01', '2026-11-30')).toBe(false);
    expect(isValidPeriod('2026-02-30', '2026-03-01')).toBe(false);
    expect(isValidPeriod('2026-11-01', '2026-11-30')).toBe(true);
    expect(toSaoPauloDay(new Date('2026-11-20T02:30:00Z'))).toBe('2026-11-19');
  });
});
