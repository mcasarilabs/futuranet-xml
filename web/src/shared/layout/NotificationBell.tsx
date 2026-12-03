import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { apiGet, apiSend } from '../api/client';
import type { ListResponse, NotificationView } from '../api/types';
import { formatDateTime } from '../format';
import { t } from '../messages';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

const NOTIFICATIONS_KEY = ['notifications'] as const;

export function NotificationBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: () => apiGet<ListResponse<NotificationView>>('/notifications'),
    refetchInterval: 30_000,
  });
  const markRead = useMutation({
    mutationFn: (id: string) => apiSend('POST', `/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
  const items = query.data?.items ?? [];
  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div className="relative">
      <Button
        variant="ghost"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={
          unread > 0 ? t('notifications.openWithCount', { count: unread }) : t('notifications.open')
        }
        onClick={() => setOpen((v) => !v)}
      >
        <Bell aria-hidden="true" className="h-5 w-5" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 rounded-full bg-red-500 px-1.5 text-xs text-white"
          >
            {unread}
          </span>
        ) : null}
      </Button>
      {open ? (
        <Card className="absolute right-0 z-20 mt-2 w-96 max-w-[90vw]">
          {items.length === 0 ? (
            <p className="text-sm text-slate-600">{t('notifications.empty')}</p>
          ) : (
            <ul className="space-y-3">
              {items.map((n) => (
                <li key={n.id} className="text-sm">
                  <p className="text-slate-900">{n.message}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(n.createdAt)}</p>
                  {n.readAt ? null : (
                    <Button size="sm" variant="ghost" onClick={() => markRead.mutate(n.id)}>
                      {t('notifications.markRead')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}
