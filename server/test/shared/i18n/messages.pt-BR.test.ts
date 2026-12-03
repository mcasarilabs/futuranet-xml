import { describe, expect, it } from 'vitest';
import { formatDateTimePt, msg } from '../../../src/shared/i18n/messages.pt-BR.js';

describe('msg', () => {
  it('interpolates {placeholders}', () => {
    expect(msg('errors.quotaExceeded', { used: 18, limit: 18, retryAt: '27/11/2026 10:05' })).toBe(
      'Limite de 18 consultas por hora atingido (18/18). Tente novamente a partir de 27/11/2026 10:05.',
    );
  });

  it('returns a message without params', () => {
    expect(msg('errors.notFound')).toBe('Recurso não encontrado.');
  });

  it('throws when a placeholder has no param', () => {
    expect(() => msg('errors.companyLocked')).toThrow(
      'missing message param "until" for errors.companyLocked',
    );
  });

  it.each([
    'CERT_EXPIRING_30',
    'CERT_EXPIRING_15',
    'CERT_EXPIRING_7',
    'CERT_EXPIRED',
    'SYNC_PAUSED_AUTH',
    'SYNC_AUDIT_589',
    'SYNC_REQUEST_INVALID',
    'SYNC_GAP_TOO_LARGE',
    'SEFAZ_UNAVAILABLE',
    'SYNC_MANUAL_RESYNC',
  ] as const)('has a notification message for %s', (kind) => {
    expect(
      msg(`notification.${kind}`, {
        cStat: '593',
        fromNsu: 1,
        toNsu: 6000,
        count: 6000,
        commonName: 'EMPRESA TESTE',
        validTo: '01/12/2026 00:00',
        nsu: '000000000000102',
        discarded: 2,
      }).length,
    ).toBeGreaterThan(10);
  });

  it('renders the auth-pause notification exactly', () => {
    expect(msg('notification.SYNC_PAUSED_AUTH', { cStat: '593' })).toBe(
      'Sincronização pausada: a SEFAZ recusou o certificado digital (cStat 593). Verifique o certificado e clique em "Retomar".',
    );
  });
});

describe('formatDateTimePt', () => {
  it('formats in America/Sao_Paulo', () => {
    expect(formatDateTimePt(new Date('2026-11-27T12:00:00.000Z'))).toBe('27/11/2026 09:00');
  });

  it('crosses the day boundary correctly', () => {
    expect(formatDateTimePt(new Date('2026-12-01T02:30:00.000Z'))).toBe('30/11/2026 23:30');
  });
});
