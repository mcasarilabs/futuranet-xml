import { describe, expect, it } from 'vitest';
import {
  formatAccessKey,
  formatCnpj,
  formatCnpjBase,
  formatCountdown,
  formatCpf,
  formatDate,
  formatDateTime,
  formatDocumentNumber,
  formatInteger,
  formatMoney,
  formatMonthLabel,
  formatNsu,
  formatPercent,
  formatSignedPercent,
  formatTime,
} from './format';

const KEY = '35261198765432000198550010004829101123456780';

describe('format', () => {
  it('formats money as R$ with a regular space', () => {
    expect(formatMoney(1234.5)).toBe('R$ 1.234,50');
    expect(formatMoney('4285910.00')).toBe('R$ 4.285.910,00');
    expect(formatMoney(0)).toBe('R$ 0,00');
  });
  it('formats a 14-digit CNPJ', () => {
    expect(formatCnpj('12345678000195')).toBe('12.345.678/0001-95');
  });
  it('returns the input when the CNPJ is not 14 digits', () => {
    expect(formatCnpj('123')).toBe('123');
  });
  it('formats CNPJ base and CPF', () => {
    expect(formatCnpjBase('12345678')).toBe('12.345.678');
    expect(formatCpf('12345678909')).toBe('123.456.789-09');
  });
  it('formats date-time in America/Sao_Paulo', () => {
    expect(formatDateTime('2026-11-29T14:38:00.000Z')).toBe('29/11/2026 11:38');
    expect(formatDateTime('2026-12-01T02:05:00.000Z')).toBe('30/11/2026 23:05');
  });
  it('formats date and time separately', () => {
    expect(formatDate('2026-11-29T14:42:00.000Z')).toBe('29/11/2026');
    expect(formatTime('2026-11-29T14:42:00.000Z')).toBe('11:42');
  });
  it('pads NSU to 15 digits', () => {
    expect(formatNsu(42)).toBe('000000000000042');
  });
  it('formats countdowns under one hour as mm:ss', () => {
    expect(formatCountdown(61_000)).toBe('01:01');
    expect(formatCountdown(60_500)).toBe('01:01');
    expect(formatCountdown(0)).toBe('00:00');
  });
  it('formats countdowns of one hour or more as h:mm:ss', () => {
    expect(formatCountdown(3_900_000)).toBe('1:05:00');
  });
  it('clamps negative countdowns to 00:00', () => {
    expect(formatCountdown(-5_000)).toBe('00:00');
  });
  it('formats integers with thousands separator', () => {
    expect(formatInteger(14820)).toBe('14.820');
  });
  it('formats a fraction as a percentage with two decimals', () => {
    expect(formatPercent(0.9998)).toBe('99,98%');
  });
  it('formats a signed percentage with one decimal', () => {
    expect(formatSignedPercent(8.4)).toBe('+8,4%');
    expect(formatSignedPercent(-2)).toBe('-2,0%');
    expect(formatSignedPercent(0)).toBe('0,0%');
  });
  it('formats a capitalized pt-BR month label', () => {
    expect(formatMonthLabel(2026, 11)).toBe('Novembro 2026');
    expect(formatMonthLabel(2027, 3)).toBe('Março 2027');
  });
  it('extracts the NF-e number from the access key', () => {
    expect(formatDocumentNumber(KEY)).toBe('000.482.910');
  });
  it('groups access key digits by four', () => {
    expect(formatAccessKey(KEY)).toBe('3526 1198 7654 3200 0198 5500 1000 4829 1011 2345 6780');
    expect(formatAccessKey('352611')).toBe('3526 11');
  });
});
