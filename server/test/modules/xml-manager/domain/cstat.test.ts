// server/test/modules/xml-manager/domain/cstat.test.ts
import { describe, expect, it } from 'vitest';
import {
  type CStatClass,
  type EventResultClass,
  classifyDistCStat,
  classifyEventCStat,
} from '../../../../src/modules/xml-manager/domain/cstat.js';

// Literal lists from design §6.5 (deliberately not imported from the source).
const AUTH = ['280', '281', '283', '284', '285', '286', '472', '473', '593'];
const REQUEST_INVALID = ['214', '215', '225', '252', '402', '404'];
const DOC_REJECTED = [
  '217',
  '236',
  '614',
  '615',
  '616',
  '617',
  '618',
  '619',
  '632',
  '640',
  '641',
  '653',
  '654',
];

describe('classifyDistCStat', () => {
  it.each<[string, CStatClass]>([
    ['138', 'DOCS_FOUND'],
    ['137', 'NO_DOCS'],
    ['656', 'IMPROPER_CONSUMPTION'],
    ['108', 'SERVICE_UNAVAILABLE'],
    ['109', 'SERVICE_UNAVAILABLE'],
    ['589', 'NSU_AHEAD'],
    ...AUTH.map((c): [string, CStatClass] => [c, 'AUTH_ERROR']),
    ...REQUEST_INVALID.map((c): [string, CStatClass] => [c, 'REQUEST_INVALID']),
    ...DOC_REJECTED.map((c): [string, CStatClass] => [c, 'DOCUMENT_REJECTED']),
    ['999', 'UNKNOWN'],
    ['100', 'UNKNOWN'],
    ['', 'UNKNOWN'],
  ])('classifies %j as %s', (cStat, expected) => {
    expect(classifyDistCStat(cStat)).toBe(expected);
  });

  it('trims surrounding whitespace', () => {
    expect(classifyDistCStat(' 138 ')).toBe('DOCS_FOUND');
  });
});

describe('classifyEventCStat', () => {
  it.each<[string, EventResultClass]>([
    ['135', 'REGISTERED'],
    ['136', 'REGISTERED'],
    ['573', 'DUPLICATE'],
    ...AUTH.map((c): [string, EventResultClass] => [c, 'AUTH_ERROR']),
    ['656', 'IMPROPER_CONSUMPTION'],
    ['108', 'SERVICE_UNAVAILABLE'],
    ['109', 'SERVICE_UNAVAILABLE'],
    ['596', 'REJECTED'],
    ['999', 'REJECTED'],
  ])('classifies %j as %s', (cStat, expected) => {
    expect(classifyEventCStat(cStat)).toBe(expected);
  });
});
