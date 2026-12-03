import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { apiGet, apiSend, type ApiError } from '../../shared/api/client';
import type {
  AccessKeyLookupResult,
  DashboardCompanyRow,
  DashboardView,
  SyncStateView,
} from '../../shared/api/types';
import {
  DEFAULT_SHELL_STATUS,
  type SefazLogDot,
  type ShellStatus,
} from '../../shared/layout/nav-types';
import { useCompanySelection } from '../../shared/selection/CompanySelectionProvider';
import { usePeriod } from '../../shared/selection/PeriodProvider';

export const POLL_INTERVAL_MS = 5000;

export function useDashboard(): UseQueryResult<DashboardView, ApiError> {
  const { selectedCompanyId, isLoading } = useCompanySelection();
  const { from, to } = usePeriod();
  return useQuery<DashboardView, ApiError>({
    queryKey: ['dashboard', selectedCompanyId, from, to],
    queryFn: () => {
      const params = new URLSearchParams({ from, to });
      if (selectedCompanyId) params.set('companyId', selectedCompanyId);
      return apiGet<DashboardView>(`/xml-manager/dashboard?${params.toString()}`);
    },
    enabled: !isLoading,
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useSyncState(companyId: string | null): UseQueryResult<SyncStateView, ApiError> {
  return useQuery<SyncStateView, ApiError>({
    queryKey: ['sync-state', companyId],
    queryFn: () => apiGet<SyncStateView>(`/xml-manager/companies/${companyId}/sync-state`),
    enabled: companyId !== null,
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function computeSefazLogDot(rows: Pick<DashboardCompanyRow, 'status'>[]): SefazLogDot {
  if (rows.some((r) => ['LOCKED_656', 'PAUSED_AUTH', 'PAUSED_AUDIT'].includes(r.status))) {
    return 'danger';
  }
  if (rows.some((r) => r.status === 'BACKOFF')) return 'warning';
  return 'ok';
}

export function useXmlManagerShellStatus(): ShellStatus {
  const { data } = useDashboard();
  if (!data) return DEFAULT_SHELL_STATUS;
  return {
    recoveryCount: data.kpis.recoveryPending,
    sefazLogDot: computeSefazLogDot(data.companies),
    sefazHealth: data.sefazHealth ?? null,
  };
}

export function useAccessKeyLookup(
  companyId: string,
): UseMutationResult<AccessKeyLookupResult, ApiError, string> {
  const queryClient = useQueryClient();
  return useMutation<AccessKeyLookupResult, ApiError, string>({
    mutationFn: (chNFe) =>
      apiSend<AccessKeyLookupResult>(
        'POST',
        `/xml-manager/companies/${companyId}/lookups/access-key`,
        { chNFe },
      ),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sync-state', companyId] }),
        queryClient.invalidateQueries({ queryKey: ['documents'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}

export type SyncActionInput =
  { kind: 'resume' } | { kind: 'resync'; ultNsu: number } | { kind: 'accept-large-gap' };

export function useSyncAction(
  companyId: string,
): UseMutationResult<SyncStateView, ApiError, SyncActionInput> {
  const queryClient = useQueryClient();
  return useMutation<SyncStateView, ApiError, SyncActionInput>({
    mutationFn: (input) =>
      apiSend<SyncStateView>(
        'POST',
        `/xml-manager/companies/${companyId}/actions/${input.kind}`,
        input.kind === 'resync' ? { ultNsu: input.ultNsu } : {},
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sync-state', companyId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}
