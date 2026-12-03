const TZ = 'America/Sao_Paulo';

const moneyFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const dtFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function parts(iso: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of dtFmt.formatToParts(new Date(iso))) out[p.type] = p.value;
  return out;
}

export function formatMoney(v: string | number): string {
  return moneyFmt.format(Number(v)).replace(/\s/g, ' ');
}

export function formatCnpj(c: string): string {
  return /^\d{14}$/.test(c)
    ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
    : c;
}

export function formatCnpjBase(base8: string): string {
  return base8.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2.$3');
}

export function formatCpf(cpf11: string): string {
  return cpf11.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}

export function formatDate(iso: string): string {
  const p = parts(iso);
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatTime(iso: string): string {
  const p = parts(iso);
  return `${p.hour}:${p.minute}`;
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

export function formatNsu(n: number): string {
  return String(n).padStart(15, '0');
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  if (s < 3600) return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function formatInteger(n: number): string {
  return intFmt.format(n);
}

export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(2).replace('.', ',')}%`;
}

export function formatSignedPercent(pct: number): string {
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%`;
}

export function formatMonthLabel(year: number, month: number): string {
  const name = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 15)),
  );
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export function formatDocumentNumber(chNFe: string): string {
  return chNFe.slice(25, 34).replace(/^(\d{3})(\d{3})(\d{3})$/, '$1.$2.$3');
}

export function formatAccessKey(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}
