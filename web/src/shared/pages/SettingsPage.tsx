import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { apiGet, apiSend, type ApiError } from '../api/client';
import type { SettingsView } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { Header } from '../layout/Header';
import { t } from '../messages';
import { Card } from '../ui/Card';
import { Switch } from '../ui/Switch';
import { useToast } from '../ui/Toast';

const SETTINGS_KEY = ['settings'] as const;

export function SettingsPage({ sections }: { sections?: ReactNode }) {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () => apiGet<SettingsView>('/settings'),
  });
  const update = useMutation<SettingsView, ApiError, boolean>({
    mutationFn: (manualCiencia) => apiSend<SettingsView>('PATCH', '/settings', { manualCiencia }),
    onSuccess: (response) => {
      queryClient.setQueryData(SETTINGS_KEY, response);
      toast.show(t('settings.saved'));
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  return (
    <>
      <Header title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <div className="mt-6 space-y-6">
        <Card title={t('settings.ciencia.title')}>
          <Switch
            label={t('settings.ciencia.label')}
            description={t('settings.ciencia.help')}
            checked={data?.manualCiencia ?? false}
            disabled={!isAdmin || update.isPending}
            onChange={(next) => update.mutate(next)}
          />
          {isAdmin ? null : (
            <p className="mt-3 text-sm text-slate-600">{t('settings.adminOnly')}</p>
          )}
        </Card>
        {sections}
      </div>
    </>
  );
}
