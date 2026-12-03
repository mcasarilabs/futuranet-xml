import { describe, expect, it } from 'vitest';
import { canRequestCiencia, documentLabel, documentStatus } from './document-status';
import { makeDocument } from '../../../test/fixtures';

describe('documentStatus', () => {
  it.each([
    [{ docType: 'PROC_NFE', cSitNfe: 1 }, 'Autorizada', 'success'],
    [{ docType: 'PROC_NFE', cSitNfe: 3 }, 'Cancelada', 'danger'],
    [{ docType: 'RES_NFE', cSitNfe: 2, cienciaStatus: null }, 'Denegada', 'neutral'],
    [{ docType: 'RES_NFE', cSitNfe: 1, cienciaStatus: null }, 'Aguardando ciência', 'info'],
    [{ docType: 'RES_NFE', cSitNfe: 1, cienciaStatus: 'PENDING' }, 'Aguardando ciência', 'info'],
    [{ docType: 'RES_NFE', cSitNfe: 1, cienciaStatus: 'SENT' }, 'Ciência enviada', 'info'],
    [{ docType: 'RES_NFE', cSitNfe: 1, cienciaStatus: 'REGISTERED' }, 'Ciência registrada', 'info'],
    [{ docType: 'RES_NFE', cSitNfe: 1, cienciaStatus: 'DUPLICATE' }, 'Ciência registrada', 'info'],
    [
      { docType: 'PROC_EVENTO', cSitNfe: null, tpEvento: '110111', xEvento: 'Cancelamento' },
      'Evento',
      'neutral',
    ],
  ] as const)('%j → %s', (overrides, label, variant) => {
    expect(documentStatus(makeDocument(overrides))).toEqual({ label, variant });
  });

  it('labels NF-e by number', () => {
    expect(documentLabel(makeDocument())).toBe('NF-e nº 000.482.910');
  });
  it('labels events by name, falling back to the event code', () => {
    expect(
      documentLabel(
        makeDocument({ docType: 'PROC_EVENTO', tpEvento: '110111', xEvento: 'Cancelamento' }),
      ),
    ).toBe('Evento • Cancelamento');
    expect(
      documentLabel(makeDocument({ docType: 'RES_EVENTO', tpEvento: '110111', xEvento: null })),
    ).toBe('Evento • 110111');
  });
  it('labels unidentified documents', () => {
    expect(documentLabel(makeDocument({ docType: 'UNKNOWN', chNFe: null }))).toBe(
      'Documento não identificado',
    );
  });
  it('allows ciência only for authorized summaries not yet sent or registered', () => {
    const res = (o: Parameters<typeof makeDocument>[0]) =>
      canRequestCiencia(makeDocument({ docType: 'RES_NFE', cSitNfe: 1, ...o }));
    expect(
      [null, 'PENDING', 'FAILED', 'REJECTED'].map((s) => res({ cienciaStatus: s as never })),
    ).toEqual([true, true, true, true]);
    expect(res({ cienciaStatus: 'SENT' })).toBe(false);
    expect(res({ cienciaStatus: 'REGISTERED' })).toBe(false);
    expect(res({ cSitNfe: 3, cienciaStatus: null })).toBe(false);
    expect(canRequestCiencia(makeDocument({ docType: 'PROC_NFE', cienciaStatus: null }))).toBe(
      false,
    );
  });
});
