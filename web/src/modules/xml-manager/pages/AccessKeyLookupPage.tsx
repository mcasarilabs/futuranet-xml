import type { SyncStateView } from '../../../shared/api/types';
import { formatCountdown } from '../../../shared/format';
import { Header } from '../../../shared/layout/Header';
import { t } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { Card } from '../../../shared/ui/Card';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { useNow } from '../../../shared/use-now';
import { useSyncState } from '../api';
import { AccessKeyLookupForm } from '../components/AccessKeyLookupForm';

export function lookupBlockedMessage(state: SyncStateView, nowMs: number): string | null {
  const remaining = (iso: string | null | undefined) =>
    formatCountdown(iso ? Date.parse(iso) - nowMs : 0);
  if (state.lockedUntil && Date.parse(state.lockedUntil) > nowMs) {
    return t('lookupPage.locked', { countdown: remaining(state.lockedUntil) });
  }
  if (state.backoffUntil && Date.parse(state.backoffUntil) > nowMs) {
    return t('lookupPage.backoff', { countdown: remaining(state.backoffUntil) });
  }
  if (['PAUSED_AUTH', 'PAUSED_AUDIT', 'DISABLED'].includes(state.status)) {
    return t('lookupPage.paused');
  }
  if (state.quota.used >= state.quota.limit) {
    return t('lookupPage.quotaExceeded', { countdown: remaining(state.quota.retryAt) });
  }
  return null;
}

export function AccessKeyLookupPage() {
  const { selectedCompanyId, companies } = useCompanySelection();
  const companyId = selectedCompanyId ?? (companies.length === 1 ? companies[0]!.id : null);
  const { data: state } = useSyncState(companyId);
  const now = useNow(true);
  const blocked = state ? lookupBlockedMessage(state, now) : null;

  return (
    <>
      <Header title={t('lookupPage.title')} subtitle={t('lookupPage.subtitle')} />
      <div className="mt-6">
        {companyId === null ? (
          <EmptyState title={t('lookupPage.selectCompany')} />
        ) : (
          <Card title={t('lookupPage.cardTitle')}>
            <div className="space-y-3">
              {state ? (
                <p className="text-sm font-medium text-slate-900">
                  {t('lookupPage.quota', { used: state.quota.used, limit: state.quota.limit })}
                </p>
              ) : null}
              <p className="text-sm text-slate-600">{t('lookupPage.quotaHelp')}</p>
              <AccessKeyLookupForm companyId={companyId} blockedMessage={blocked} />
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
