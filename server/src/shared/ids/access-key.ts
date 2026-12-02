/** Keeps digits only. */
export function normalizeAccessKey(input: string): string {
  return input.replace(/\D/g, '');
}

/** Mod-11 check digit of the first 43 digits: weights 2..9 cycling from the right. */
export function accessKeyCheckDigit(first43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += Number(first43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/** 44 digits (after normalization) with a correct check digit. */
export function isValidAccessKey(input: string): boolean {
  const key = normalizeAccessKey(input);
  if (!/^\d{44}$/.test(key)) return false;
  return Number(key[43]) === accessKeyCheckDigit(key.slice(0, 43));
}
