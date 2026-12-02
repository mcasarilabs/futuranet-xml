// server/test/modules/xml-manager/domain/document-types.test.ts
import { describe, expect, it } from 'vitest';
import {
  DOC_SOURCES,
  DOC_TYPES,
  QUERY_TYPES,
  REQUEST_ORIGINS,
  isEnvironment,
} from '../../../../src/modules/xml-manager/domain/document-types.js';

describe('document type catalogs', () => {
  it('lists every DocType', () => {
    expect(DOC_TYPES).toEqual(['RES_NFE', 'PROC_NFE', 'RES_EVENTO', 'PROC_EVENTO', 'UNKNOWN']);
  });
  it('lists every DocSource', () => {
    expect(DOC_SOURCES).toEqual(['DIST_NSU', 'CONS_NSU', 'CONS_CH_NFE', 'IMPORT']);
  });
  it('lists every QueryType', () => {
    expect(QUERY_TYPES).toEqual(['DIST_NSU', 'CONS_NSU', 'CONS_CH_NFE', 'EVENT_CIENCIA']);
  });
  it('lists every RequestOrigin', () => {
    expect(REQUEST_ORIGINS).toEqual(['SCHEDULER', 'RECOVERY', 'MANUAL', 'CIENCIA']);
  });
});

describe('isEnvironment', () => {
  it('accepts 1 (production) and 2 (homologation) only', () => {
    expect(isEnvironment(1)).toBe(true);
    expect(isEnvironment(2)).toBe(true);
    expect(isEnvironment(0)).toBe(false);
    expect(isEnvironment(3)).toBe(false);
  });
});
