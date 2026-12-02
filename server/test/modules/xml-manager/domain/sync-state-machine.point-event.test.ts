import { describe, expect, it } from 'vitest';
import type { SyncEvent } from '../../../../src/modules/xml-manager/domain/sync-state.js';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, plusMin } from '../../../support/sync-state.js';

const point = (cStat: string): SyncEvent => ({
  kind: 'POINT_RESPONSE',
  queryType: 'CONS_NSU',
  cStat,
  xMotivo: 'motivo ' + cStat,
});
const recovering = baseState({ status: 'RECOVERING_GAPS', recoveryTargetNsu: 10, localUltNsu: 4 });

describe('transition: POINT_RESPONSE (consNSU / consChNFe)', () => {
  it.each(['138', '137', '217', '632', '589'])('%s leaves the company state untouched', (cStat) => {
    expect(transition(recovering, point(cStat), NOW, SYNC_CFG)).toEqual({
      state: recovering,
      effects: [],
    });
  });

  it('656 locks every service for 65 minutes and keeps the recovery target', () => {
    const { state, effects } = transition(recovering, point('656'), NOW, SYNC_CFG);
    expect([
      state.status,
      state.lockedUntil,
      state.recoveryTargetNsu,
      state.localUltNsu,
      state.lastCStat,
    ]).toEqual(['LOCKED_656', plusMin(65), 10, 4, '656']);
    expect(effects).toEqual([]);
  });

  it('108 backs off and resumes RECOVERING_GAPS', () => {
    const { state } = transition(recovering, point('108'), NOW, SYNC_CFG);
    expect([state.status, state.backoffUntil, state.resumeStatus]).toEqual([
      'BACKOFF',
      plusMin(5),
      'RECOVERING_GAPS',
    ]);
  });

  it('an unknown cStat backs off', () => {
    expect(transition(recovering, point('999'), NOW, SYNC_CFG).state.status).toBe('BACKOFF');
  });

  it('593 pauses with CERT_ERROR_593', () => {
    const { state, effects } = transition(
      baseState(),
      { kind: 'POINT_RESPONSE', queryType: 'CONS_CH_NFE', cStat: '593', xMotivo: 'x' },
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.pauseReason]).toEqual(['PAUSED_AUTH', 'CERT_ERROR_593']);
    expect(effects).toEqual([
      { kind: 'NOTIFY', notification: 'SYNC_PAUSED_AUTH', params: { cStat: '593' } },
    ]);
  });

  it('404 pauses with REQUEST_INVALID_404', () => {
    expect(transition(baseState(), point('404'), NOW, SYNC_CFG).state.pauseReason).toBe(
      'REQUEST_INVALID_404',
    );
  });
});

describe('transition: EVENT_RESPONSE (ciência)', () => {
  const event = (
    resultClass: Extract<SyncEvent, { kind: 'EVENT_RESPONSE' }>['resultClass'],
    cStat: string,
  ): SyncEvent => ({ kind: 'EVENT_RESPONSE', resultClass, cStat, xMotivo: 'x' });

  it('656 locks the company (conservative Rule 3)', () => {
    const { state } = transition(
      baseState({ status: 'WAITING_WINDOW', distNotBefore: plusMin(30) }),
      event('IMPROPER_CONSUMPTION', '656'),
      NOW,
      SYNC_CFG,
    );
    expect([state.status, state.lockedUntil, state.distNotBefore]).toEqual([
      'LOCKED_656',
      plusMin(65),
      plusMin(30),
    ]);
  });

  it('auth error pauses the company', () => {
    expect(transition(baseState(), event('AUTH_ERROR', '593'), NOW, SYNC_CFG).state.status).toBe(
      'PAUSED_AUTH',
    );
  });

  it.each([
    ['REGISTERED', '135'],
    ['DUPLICATE', '573'],
    ['REJECTED', '494'],
    ['SERVICE_UNAVAILABLE', '108'],
  ] as const)('%s does not change the company state', (cls, cStat) => {
    const before = baseState();
    expect(transition(before, event(cls, cStat), NOW, SYNC_CFG)).toEqual({
      state: before,
      effects: [],
    });
  });
});
