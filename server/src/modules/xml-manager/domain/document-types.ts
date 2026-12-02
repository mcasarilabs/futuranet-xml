export const DOC_TYPES = ['RES_NFE', 'PROC_NFE', 'RES_EVENTO', 'PROC_EVENTO', 'UNKNOWN'] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_SOURCES = ['DIST_NSU', 'CONS_NSU', 'CONS_CH_NFE', 'IMPORT'] as const;
export type DocSource = (typeof DOC_SOURCES)[number];

/** 1 = production, 2 = homologation (tpAmb). */
export type Environment = 1 | 2;

export const QUERY_TYPES = ['DIST_NSU', 'CONS_NSU', 'CONS_CH_NFE', 'EVENT_CIENCIA'] as const;
export type QueryType = (typeof QUERY_TYPES)[number];

export const REQUEST_ORIGINS = ['SCHEDULER', 'RECOVERY', 'MANUAL', 'CIENCIA'] as const;
export type RequestOrigin = (typeof REQUEST_ORIGINS)[number];

export function isEnvironment(value: number): value is Environment {
  return value === 1 || value === 2;
}
