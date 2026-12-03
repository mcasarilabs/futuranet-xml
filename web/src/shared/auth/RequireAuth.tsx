import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { t } from '../messages';
import { EmptyState } from '../ui/EmptyState';
import { useAuth } from './AuthProvider';

export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === 'loading') {
    return <p className="p-6 text-sm text-slate-500">{t('shell.loading')}</p>;
  }
  if (auth.status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (auth.user?.kind === 'PLATFORM') {
    return <EmptyState title={t('platform.title')} description={t('platform.unavailable')} />;
  }
  return <>{children}</>;
}
