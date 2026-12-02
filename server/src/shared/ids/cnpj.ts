// v1 handles numeric 14-digit CNPJs only (alphanumeric CNPJs: docs/ROADMAP.md). All CNPJ
// validation and normalization lives here so that change stays local.

const FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const SECOND_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Keeps digits only. */
export function normalizeCnpj(input: string): string {
  return input.replace(/\D/g, '');
}

function checkDigit(digits: number[], weights: number[]): number {
  const sum = digits.reduce((acc, d, i) => acc + d * (weights[i] ?? 0), 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/** 14 digits, mod-11 check digits, not all digits equal. Letters are rejected (numeric-only v1). */
export function isValidCnpj(input: string): boolean {
  if (!/^[\d./\-\s]*$/.test(input)) return false;
  const cnpj = normalizeCnpj(input);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digits = cnpj.split('').map(Number);
  const first = checkDigit(digits.slice(0, 12), FIRST_WEIGHTS);
  const second = checkDigit(digits.slice(0, 13), SECOND_WEIGHTS);
  return digits[12] === first && digits[13] === second;
}

/** "12345678000195" → "12.345.678/0001-95". */
export function formatCnpj(cnpj14: string): string {
  if (!/^\d{14}$/.test(cnpj14)) throw new RangeError(`CNPJ must have 14 digits: ${cnpj14}`);
  return cnpj14.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

/** First 8 digits (the certificate's CNPJ base). */
export function cnpjBase(cnpj14: string): string {
  return cnpj14.slice(0, 8);
}
