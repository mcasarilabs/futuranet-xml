const MINUTE_MS = 60_000;

/** Backoff after a SEFAZ failure: min(5 min · 2^attempts, 60 min). */
export function backoffDelayMs(attempts: number): number {
  if (!Number.isInteger(attempts) || attempts < 0) {
    throw new RangeError(`attempts must be a non-negative integer: ${attempts}`);
  }
  return Math.min(5 * MINUTE_MS * 2 ** attempts, 60 * MINUTE_MS);
}
