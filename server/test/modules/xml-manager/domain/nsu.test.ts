// server/test/modules/xml-manager/domain/nsu.test.ts
import { describe, expect, it } from 'vitest';
import { MAX_NSU, formatNsu, parseNsu } from '../../../../src/modules/xml-manager/domain/nsu.js';

describe('formatNsu', () => {
  it.each([
    [0, '000000000000000'],
    [1, '000000000000001'],
    [10, '000000000000010'],
    [999_999_999_999_999, '999999999999999'],
  ])('formats %d as %s', (n, expected) => {
    expect(formatNsu(n)).toBe(expected);
  });

  it.each([-1, 1.5, 1_000_000_000_000_000, Number.NaN])('rejects %d with RangeError', (n) => {
    expect(() => formatNsu(n)).toThrow(RangeError);
  });
});

describe('parseNsu', () => {
  it.each([
    ['000000000000010', 10],
    ['10', 10],
    ['0', 0],
    ['999999999999999', 999_999_999_999_999],
  ])('parses %s as %d', (s, expected) => {
    expect(parseNsu(s)).toBe(expected);
  });

  it.each(['', '0000000000000001', '12a', '-1', ' 10'])('rejects %j with RangeError', (s) => {
    expect(() => parseNsu(s)).toThrow(RangeError);
  });

  it('round-trips with formatNsu up to MAX_NSU', () => {
    expect(MAX_NSU).toBe(999_999_999_999_999);
    expect(parseNsu(formatNsu(MAX_NSU))).toBe(MAX_NSU);
  });
});
