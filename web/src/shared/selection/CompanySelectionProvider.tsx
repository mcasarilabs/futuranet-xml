import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { apiGet } from '../api/client';
import type { CompanyView, ListResponse } from '../api/types';

export const SELECTED_COMPANY_STORAGE_KEY = 'gx.selectedCompanyId';

interface CompanySelection {
  companies: CompanyView[];
  isLoading: boolean;
  /** null = "Todos os CNPJs". */
  selectedCompanyId: string | null;
  selectedCompany: CompanyView | null;
  select(id: string | null): void;
}

const CompanySelectionContext = createContext<CompanySelection | null>(null);

function readStored(): string | null {
  try {
    return localStorage.getItem(SELECTED_COMPANY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function CompanySelectionProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<string | null>(readStored);
  const query = useQuery({
    queryKey: ['companies'],
    queryFn: () => apiGet<ListResponse<CompanyView>>('/companies'),
  });

  const select = useCallback((id: string | null) => {
    try {
      if (id === null) localStorage.removeItem(SELECTED_COMPANY_STORAGE_KEY);
      else localStorage.setItem(SELECTED_COMPANY_STORAGE_KEY, id);
    } catch {
      // Selection still works for this page view.
    }
    setStored(id);
  }, []);

  const companies = useMemo(() => query.data?.items ?? [], [query.data]);
  const selectedCompany = companies.find((c) => c.id === stored) ?? null;
  const value = useMemo<CompanySelection>(
    () => ({
      companies,
      isLoading: query.isPending,
      selectedCompanyId: selectedCompany?.id ?? null,
      selectedCompany,
      select,
    }),
    [companies, query.isPending, selectedCompany, select],
  );
  return (
    <CompanySelectionContext.Provider value={value}>{children}</CompanySelectionContext.Provider>
  );
}

export function useCompanySelection(): CompanySelection {
  const ctx = useContext(CompanySelectionContext);
  if (!ctx) throw new Error('useCompanySelection must be used inside CompanySelectionProvider');
  return ctx;
}
