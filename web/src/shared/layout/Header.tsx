import { Calendar, Search } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../messages';
import { usePeriod } from '../selection/PeriodProvider';
import { NotificationBell } from './NotificationBell';
import { useShell } from './shell-context';

export function Header(props: { title: string; subtitle?: string; action?: ReactNode }) {
  const { searchPath } = useShell();
  const period = usePeriod();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`${searchPath}?q=${encodeURIComponent(q)}`);
  }
  function onPeriodChange(value: string) {
    const [year, month] = value.split('-').map(Number);
    if (year && month) period.setPeriod(year, month);
  }

  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">{props.title}</h1>
        {props.subtitle ? <p className="text-slate-600">{props.subtitle}</p> : null}
      </div>
      <div className="flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <NotificationBell />
          <form role="search" onSubmit={onSubmit} className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            />
            <input
              type="search"
              aria-label={t('header.search.label')}
              placeholder={t('header.search.placeholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-[420px] max-w-full rounded-lg border border-card-border bg-card py-2 pl-9 pr-3 text-sm"
            />
          </form>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Calendar
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            />
            <select
              aria-label={t('header.period.label')}
              value={period.value}
              onChange={(e) => onPeriodChange(e.target.value)}
              className="rounded-lg border border-card-border bg-card py-2 pl-9 pr-3 text-sm"
            >
              {period.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          {props.action}
        </div>
      </div>
    </header>
  );
}
