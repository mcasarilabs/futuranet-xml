import { useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../../../shared/auth/AuthProvider';
import type { ApiError } from '../../../shared/api/client';
import { formatDateTime, formatNsu } from '../../../shared/format';
import { t } from '../../../shared/messages';
import { companyOptionLabel } from '../../../shared/selection/company-label';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { Button } from '../../../shared/ui/Button';
import { Drawer } from '../../../shared/ui/Drawer';
import { Input } from '../../../shared/ui/Input';
import { useToast } from '../../../shared/ui/Toast';
import { useNow } from '../../../shared/use-now';
import { useSyncAction, useSyncState, type SyncActionInput } from '../api';
import { SyncStatusBadge } from './SyncStatusBadge';
import { pauseReasonLabel } from './sync-status';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-600">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function Actions({
  companyId,
  pauseReason,
  status,
}: {
  companyId: string;
  status: string;
  pauseReason: string | null;
}) {
  const toast = useToast();
  const action = useSyncAction(companyId);
  const [resyncOpen, setResyncOpen] = useState(false);
  const [nsu, setNsu] = useState('');
  const [invalid, setInvalid] = useState(false);

  function run(input: SyncActionInput) {
    action.mutate(input, {
      onSuccess: () => toast.show(t('syncDrawer.actionDone')),
      onError: (err: ApiError) => toast.show(err.message, 'error'),
    });
  }
  function onResync(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{1,15}$/.test(nsu)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    run({ kind: 'resync', ultNsu: Number(nsu) });
  }

  const paused = status === 'PAUSED_AUTH' || status === 'PAUSED_AUDIT';
  const audit = status === 'PAUSED_AUDIT';
  if (!paused) return null;
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => run({ kind: 'resume' })} loading={action.isPending}>
          {t('syncDrawer.resume')}
        </Button>
        {audit ? (
          <Button variant="secondary" onClick={() => setResyncOpen(true)}>
            {t('syncDrawer.resync')}
          </Button>
        ) : null}
        {audit && pauseReason === 'GAP_TOO_LARGE' ? (
          <Button variant="secondary" onClick={() => run({ kind: 'accept-large-gap' })}>
            {t('syncDrawer.acceptGap')}
          </Button>
        ) : null}
      </div>
      {audit && resyncOpen ? (
        <form onSubmit={onResync} noValidate className="space-y-2">
          <p className="text-sm text-slate-600">{t('syncDrawer.resyncWarning')}</p>
          <Input
            label={t('syncDrawer.resyncNsu')}
            inputMode="numeric"
            value={nsu}
            error={invalid ? t('syncDrawer.resyncInvalid') : null}
            onChange={(e) => setNsu(e.target.value)}
          />
          <Button type="submit" loading={action.isPending}>
            {t('syncDrawer.resyncConfirm')}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

export function SyncStateDrawer(props: { companyId: string | null; onClose(): void }) {
  const { isAdmin } = useAuth();
  const { companies } = useCompanySelection();
  const now = useNow(true, 30_000);
  const query = useSyncState(props.companyId);
  const company = companies.find((c) => c.id === props.companyId);
  const title = company
    ? t('syncDrawer.title', { company: companyOptionLabel(company) })
    : t('syncDrawer.titleFallback');
  const s = query.data;

  const nextAt = s
    ? [s.distNotBefore, s.lockedUntil, s.backoffUntil]
        .filter((v): v is string => v !== null && Date.parse(v) > now)
        .sort()
        .at(-1)
    : undefined;

  return (
    <Drawer open={props.companyId !== null} title={title} onClose={props.onClose}>
      {s && props.companyId ? (
        <>
          <dl className="divide-y divide-card-border">
            <Row label={t('syncDrawer.status')}>
              <SyncStatusBadge state={s} />
            </Row>
            <Row label={t('syncDrawer.localUltNsu')}>{formatNsu(s.localUltNsu)}</Row>
            <Row label={t('syncDrawer.maxNsu')}>
              {s.maxNsu === null ? t('common.dash') : formatNsu(s.maxNsu)}
            </Row>
            <Row label={t('syncDrawer.quota')}>
              {t('syncDrawer.quotaValue', { used: s.quota.used, limit: s.quota.limit })}
            </Row>
            <Row label={t('syncDrawer.nextQuery')}>
              {nextAt ? formatDateTime(nextAt) : t('syncDrawer.nextQueryNow')}
            </Row>
            <Row label={t('syncDrawer.lastResponse')}>
              {s.lastCStat ? `${s.lastCStat} — ${s.lastXMotivo ?? ''}` : t('common.dash')}
            </Row>
            {s.pauseReason ? (
              <Row label={t('syncDrawer.pauseReason')}>{pauseReasonLabel(s.pauseReason)}</Row>
            ) : null}
            {s.recovery.total > 0 ? (
              <Row label={t('syncDrawer.recovery')}>
                {t('syncDrawer.recoveryValue', { done: s.recovery.done, total: s.recovery.total })}
              </Row>
            ) : null}
          </dl>
          {isAdmin ? (
            <Actions companyId={props.companyId} status={s.status} pauseReason={s.pauseReason} />
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}
