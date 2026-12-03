import { describe, expect, it } from 'vitest';
import { syncStatusPresentation } from './sync-status';
import { makeSyncState, NOW } from '../../../test/fixtures';

const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const m = (min: number, s = 0) => (min * 60 + s) * 1000;

describe('syncStatusPresentation (design §9 status labels)', () => {
  it.each([
    ['ACTIVE', {}, 'Ativo', 'success'],
    ['WAITING_WINDOW', { distNotBefore: at(m(42, 10)) }, 'Aguardando janela de 1h • 42:10', 'info'],
    ['WAITING_WINDOW', { distNotBefore: null }, 'Aguardando janela de 1h', 'info'],
    ['LOCKED_656', { lockedUntil: at(m(58, 40)) }, 'Bloqueado (656) • 58:40', 'danger'],
    ['LOCKED_656', { lockedUntil: at(m(65)) }, 'Bloqueado (656) • 1:05:00', 'danger'],
    ['LOCKED_656', { lockedUntil: at(-1000) }, 'Bloqueado (656) • 00:00', 'danger'],
    [
      'RECOVERING_GAPS',
      { recovery: { done: 2, total: 5 } },
      'Recuperando lacunas • 2 / 5 NSUs',
      'warning',
    ],
    [
      'BACKOFF',
      { backoffUntil: at(m(4, 59)) },
      'SEFAZ indisponível — nova tentativa em 04:59',
      'warning',
    ],
    ['PAUSED_AUTH', {}, 'Pausado — erro de certificado', 'danger'],
    ['PAUSED_AUDIT', {}, 'Pausado — requer revisão', 'danger'],
    ['DISABLED', {}, 'Desativado', 'neutral'],
  ] as const)('%s %j → "%s"', (status, extra, label, variant) => {
    const p = syncStatusPresentation({ ...makeSyncState(), status, ...extra }, NOW.getTime());
    expect(p.label).toBe(label);
    expect(p.variant).toBe(variant);
  });
});
