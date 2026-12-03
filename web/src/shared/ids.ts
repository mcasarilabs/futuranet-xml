export function normalizeDigits(s: string): string {
  return s.replace(/\D/g, '');
}

function cnpjDigit(digits: string, weights: number[]): number {
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCnpj(s: string): boolean {
  const d = normalizeDigits(s);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const d1 = cnpjDigit(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = cnpjDigit(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(d[12]) && d2 === Number(d[13]);
}

export function isValidAccessKey(s: string): boolean {
  const d = normalizeDigits(s);
  if (d.length !== 44) return false;
  let sum = 0;
  let weight = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(d[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return (rest < 2 ? 0 : 11 - rest) === Number(d[43]);
}
