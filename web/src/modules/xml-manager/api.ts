import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { apiDownload, apiGet, apiSend, apiUpload, type ApiError } from '../../shared/api/client';
import { t } from '../../shared/messages';
import { useToast } from '../../shared/ui/Toast';
import type {
  AccessKeyLookupResult,
  CienciaRequestResult,
  DashboardCompanyRow,
  DashboardView,
  DocumentDetail,
  DocumentListItem,
  Paged,
  ImportResult,
  QueryType,
  RecoveryQueueView,
  RecoveryStatus,
  SefazRequestView,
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

export const documentXmlUrl = (id: string): string => `/api/xml-manager/documents/${id}/xml`;

export function useRequestCiencia(): UseMutationResult<CienciaRequestResult, ApiError, string> {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation<CienciaRequestResult, ApiError, string>({
    mutationFn: (documentId) =>
      apiSend<CienciaRequestResult>('POST', `/xml-manager/documents/${documentId}/ciencia`),
    onSuccess: (result) => {
      toast.show(
        result.status === 'ENQUEUED' ? t('ciencia.enqueued') : t('ciencia.alreadyRequested'),
      );
    },
    onError: (err) => toast.show(err.message, 'error'),
    onSettled: async (_result, _error, documentId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['documents'] }),
        queryClient.invalidateQueries({ queryKey: ['document', documentId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}

export function useImportXml(): UseMutationResult<
  ImportResult,
  ApiError,
  { companyId: string; files: File[] }
> {
  const queryClient = useQueryClient();
  return useMutation<ImportResult, ApiError, { companyId: string; files: File[] }>({
    mutationFn: async ({ companyId, files }) => {
      const total: ImportResult = { imported: 0, duplicates: 0, skipped: [] };
      for (const file of files) {
        const form = new FormData();
        form.append('companyId', companyId);
        form.append('file', file);
        const res = await apiUpload<ImportResult>('/xml-manager/imports', form);
        total.imported += res.imported;
        total.duplicates += res.duplicates;
        total.skipped.push(...res.skipped);
      }
      return total;
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['documents'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}

export interface DocumentFilter {
  companyId?: string;
  from?: string;
  to?: string;
  chNFe?: string;
  emitter?: string;
  /** 'PROC_NFE' | 'RES_NFE' | 'RES_EVENTO,PROC_EVENTO' */
  docType?: string;
  cSitNFe?: '1' | '2' | '3';
  page: number;
  pageSize: number;
}

export function useDocuments(
  filter: DocumentFilter,
  enabled: boolean,
): UseQueryResult<Paged<DocumentListItem>, ApiError> {
  return useQuery<Paged<DocumentListItem>, ApiError>({
    queryKey: ['documents', filter],
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filter)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      return apiGet<Paged<DocumentListItem>>(`/xml-manager/documents?${params.toString()}`);
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useDocument(id: string | null): UseQueryResult<DocumentDetail, ApiError> {
  return useQuery<DocumentDetail, ApiError>({
    queryKey: ['document', id],
    queryFn: () => apiGet<DocumentDetail>(`/xml-manager/documents/${id}`),
    enabled: id !== null,
  });
}

export function exportDocumentsZip(ids: string[]): Promise<void> {
  return apiDownload('/xml-manager/documents/export', { ids }, 'xmls.zip');
}

export function useRecoveryQueue(
  companyId: string | null,
  status: RecoveryStatus | null,
  page: number,
): UseQueryResult<RecoveryQueueView, ApiError> {
  return useQuery<RecoveryQueueView, ApiError>({
    queryKey: ['recovery-queue', companyId, status, page],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      params.set('page', String(page));
      return apiGet<RecoveryQueueView>(
        `/xml-manager/companies/${companyId}/recovery-queue?${params.toString()}`,
      );
    },
    enabled: companyId !== null,
    refetchInterval: POLL_INTERVAL_MS,
    placeholderData: keepPreviousData,
  });
}

export interface SefazRequestFilter {
  companyId?: string;
  queryType?: QueryType;
  cStat?: string;
  from: string;
  to: string;
  page: number;
}

export function useSefazRequests(
  filter: SefazRequestFilter,
  enabled: boolean,
): UseQueryResult<Paged<SefazRequestView>, ApiError> {
  return useQuery<Paged<SefazRequestView>, ApiError>({
    queryKey: ['sefaz-requests', filter],
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filter)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      return apiGet<Paged<SefazRequestView>>(`/xml-manager/sefaz-requests?${params.toString()}`);
    },
    enabled,
    refetchInterval: POLL_INTERVAL_MS,
    placeholderData: keepPreviousData,
  });
}
