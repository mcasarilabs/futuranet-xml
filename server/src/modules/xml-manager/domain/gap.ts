export type GapPlan =
  | { kind: 'NONE' }
  | { kind: 'ENQUEUE'; fromNsu: number; toNsu: number }
  | { kind: 'TOO_LARGE'; fromNsu: number; toNsu: number };

/**
 * Plans the missing NSU range after a 656 (design §7). Never moves backwards: an absent
 * ultNSU, or one at or below the local value, means there is no gap to recover.
 */
export function planGap(
  localUltNsu: number,
  sefazUltNsu: number | null,
  maxGapEnqueue: number,
): GapPlan {
  if (sefazUltNsu === null || sefazUltNsu <= localUltNsu) return { kind: 'NONE' };
  const range = { fromNsu: localUltNsu + 1, toNsu: sefazUltNsu };
  if (sefazUltNsu - localUltNsu > maxGapEnqueue) return { kind: 'TOO_LARGE', ...range };
  return { kind: 'ENQUEUE', ...range };
}
