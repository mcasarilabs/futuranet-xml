export const MAX_NSU = 999_999_999_999_999;

/** Formats an NSU as the 15-digit zero-padded string used on the SEFAZ wire. */
export function formatNsu(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > MAX_NSU) {
    throw new RangeError(`NSU out of range: ${n}`);
  }
  return n.toString().padStart(15, '0');
}

/** Parses a 1–15 digit NSU string into a number. */
export function parseNsu(s: string): number {
  if (!/^\d{1,15}$/.test(s)) {
    throw new RangeError(`Invalid NSU: ${JSON.stringify(s)}`);
  }
  return Number(s);
}
