import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { t } from '../messages';
import { useCompanySelection } from '../selection/CompanySelectionProvider';
import { companyOptionLabel } from '../selection/company-label';

export function CnpjSelector() {
  const { companies, selectedCompany, select } = useCompanySelection();
  const [open, setOpen] = useState(false);
  const currentLabel = selectedCompany
    ? companyOptionLabel(selectedCompany)
    : t('cnpjSelector.all');

  const choose = (id: string | null) => {
    select(id);
    setOpen(false);
  };

  const options: { id: string | null; label: string }[] = [
    { id: null, label: t('cnpjSelector.all') },
    ...companies.map((c) => ({ id: c.id, label: companyOptionLabel(c) })),
  ];

  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-sidebar-text"
      >
        <span className="truncate">{currentLabel}</span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={t('cnpjSelector.label')}
          className="absolute left-0 right-0 z-40 mt-1 rounded-lg border border-card-border bg-card py-1 text-sm shadow-card"
        >
          {options.map((o) => (
            <li
              key={o.id ?? 'all'}
              role="option"
              aria-selected={(o.id ?? null) === (selectedCompany?.id ?? null)}
              tabIndex={0}
              onClick={() => choose(o.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') choose(o.id);
              }}
              className={clsx(
                'cursor-pointer px-3 py-2 text-slate-800 hover:bg-slate-100',
                (o.id ?? null) === (selectedCompany?.id ?? null) && 'font-medium',
              )}
            >
              {o.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
