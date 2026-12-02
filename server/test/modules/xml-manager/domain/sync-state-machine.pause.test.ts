import { describe, expect, it } from 'vitest';
import { transition } from '../../../../src/modules/xml-manager/domain/sync-state-machine.js';
import { NOW, SYNC_CFG, baseState, distEvent } from '../../../support/sync-state.js';

describe('transition: pauses', () => {
  it('589 pauses for audit and notifies', () => {
    const { state, effects } = transition(baseState(), distEvent('589', 100, 90), NOW, SYNC_CFG);
    expect([state.status, state.pauseReason, state.localUltNsu, state.lastCStat]).toEqual([
      'PAUSED_AUDIT',
      'AUDIT_589',
      100,
      '589',
    ]);
    expect(effects).toEqual([
      { kind: 'NOTIFY', notification: 'SYNC_AUDIT_589', params: { cStat: '589' } },
    ]);
  });

  it.each(['280', '281', '283', '284', '285', '286', '472', '473', '593'])(
    'auth code %s pauses with CERT_ERROR_<cStat>',
    (cStat) => {
      const { state, effects } = transition(
        baseState(),
        distEvent(cStat, null, null),
        NOW,
        SYNC_CFG,
      );
      expect([state.status, state.pauseReason, state.localUltNsu]).toEqual([
        'PAUSED_AUTH',
        `CERT_ERROR_${cStat}`,
        100,
      ]);
      expect(effects).toEqual([
        { kind: 'NOTIFY', notification: 'SYNC_PAUSED_AUTH', params: { cStat } },
      ]);
    },
  );

  it.each(['214', '215', '225', '252', '402', '404'])(
    'request-invalid code %s pauses for audit, never retrying',
    (cStat) => {
      const { state, effects } = transition(
        baseState(),
        distEvent(cStat, null, null),
        NOW,
        SYNC_CFG,
      );
      expect([state.status, state.pauseReason, state.backoffUntil]).toEqual([
        'PAUSED_AUDIT',
        `REQUEST_INVALID_${cStat}`,
        null,
      ]);
      expect(effects).toEqual([
        { kind: 'NOTIFY', notification: 'SYNC_REQUEST_INVALID', params: { cStat } },
      ]);
    },
  );
});
