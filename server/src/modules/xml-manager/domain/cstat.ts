export const AUTH_ERROR_CSTATS: readonly string[] = [
  '280',
  '281',
  '283',
  '284',
  '285',
  '286',
  '472',
  '473',
  '593',
];
export const REQUEST_INVALID_CSTATS: readonly string[] = ['214', '215', '225', '252', '402', '404'];
export const DOCUMENT_REJECTED_CSTATS: readonly string[] = [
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

export type CStatClass =
  | 'DOCS_FOUND'
  | 'NO_DOCS'
  | 'IMPROPER_CONSUMPTION'
  | 'SERVICE_UNAVAILABLE'
  | 'NSU_AHEAD'
  | 'AUTH_ERROR'
  | 'REQUEST_INVALID'
  | 'DOCUMENT_REJECTED'
  | 'UNKNOWN';

/** Classifies a NFeDistribuicaoDFe cStat (design §6.5). Unknown codes are UNKNOWN, never guessed. */
export function classifyDistCStat(cStat: string): CStatClass {
  const code = cStat.trim();
  switch (code) {
    case '138':
      return 'DOCS_FOUND';
    case '137':
      return 'NO_DOCS';
    case '656':
      return 'IMPROPER_CONSUMPTION';
    case '108':
    case '109':
      return 'SERVICE_UNAVAILABLE';
    case '589':
      return 'NSU_AHEAD';
  }
  if (AUTH_ERROR_CSTATS.includes(code)) return 'AUTH_ERROR';
  if (REQUEST_INVALID_CSTATS.includes(code)) return 'REQUEST_INVALID';
  if (DOCUMENT_REJECTED_CSTATS.includes(code)) return 'DOCUMENT_REJECTED';
  return 'UNKNOWN';
}

export type EventResultClass =
  | 'REGISTERED'
  | 'DUPLICATE'
  | 'AUTH_ERROR'
  | 'IMPROPER_CONSUMPTION'
  | 'SERVICE_UNAVAILABLE'
  | 'REJECTED';

/** Classifies the cStat of a single event result (NFeRecepcaoEvento4). */
export function classifyEventCStat(cStat: string): EventResultClass {
  const code = cStat.trim();
  if (code === '135' || code === '136') return 'REGISTERED';
  if (code === '573') return 'DUPLICATE';
  if (AUTH_ERROR_CSTATS.includes(code)) return 'AUTH_ERROR';
  if (code === '656') return 'IMPROPER_CONSUMPTION';
  if (code === '108' || code === '109') return 'SERVICE_UNAVAILABLE';
  return 'REJECTED';
}
