/** Brazil has no DST since 2019, so America/Sao_Paulo is a fixed UTC-03:00. */
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDay(day: string): { y: number; m: number; d: number } | null {
  const match = DAY_RE.exec(day);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

const fmt = (date: Date): string => date.toISOString().slice(0, 10);
const addDays = (day: string, n: number): string => {
  const p = parseDay(day)!;
  return fmt(new Date(Date.UTC(p.y, p.m - 1, p.d + n)));
};

export function dayRangeSaoPaulo(fromDay: string, toDay: string): { from: Date; to: Date } {
  return {
    from: new Date(`${fromDay}T00:00:00-03:00`),
    to: new Date(`${addDays(toDay, 1)}T00:00:00-03:00`),
  };
}

export function toSaoPauloDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function currentMonthSaoPaulo(now: Date): { fromDay: string; toDay: string } {
  const p = parseDay(toSaoPauloDay(now))!;
  const fromDay = `${String(p.y).padStart(4, '0')}-${String(p.m).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(p.y, p.m, 0));
  return { fromDay, toDay: fmt(lastDay) };
}

export function daysInRange(fromDay: string, toDay: string): string[] {
  const out: string[] = [];
  for (let day = fromDay; day <= toDay; day = addDays(day, 1)) out.push(day);
  return out;
}

export function isValidPeriod(fromDay: string, toDay: string, maxDays = 366): boolean {
  if (!parseDay(fromDay) || !parseDay(toDay)) return false;
  if (fromDay > toDay) return false;
  return daysInRange(fromDay, toDay).length <= maxDays;
}
