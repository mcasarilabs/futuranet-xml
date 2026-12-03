import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiGet, apiSend, apiUpload, type ApiError } from '../api/client';
import type { CertificateView, ListResponse } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { formatCnpjBase, formatCpf, formatDate } from '../format';
import { Header } from '../layout/Header';
import { t } from '../messages';
import { Badge, type BadgeVariant } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Table, type TableColumn } from '../ui/Table';
import { useToast } from '../ui/Toast';
import { useNow } from '../use-now';

const DAY_MS = 86_400_000;

export function certificateExpiry(
  validTo: string,
  nowMs: number,
): { label: string; variant: BadgeVariant } {
  const end = Date.parse(validTo);
  if (end <= nowMs) return { label: t('certificates.expired'), variant: 'danger' };
  const days = Math.ceil((end - nowMs) / DAY_MS);
  if (days === 1) return { label: t('certificates.expiresInOneDay'), variant: 'danger' };
  const label = t('certificates.expiresInDays', { days });
  if (days <= 7) return { label, variant: 'danger' };
  if (days <= 30) return { label, variant: 'warning' };
  return { label, variant: 'success' };
}

const CERT_FILE = /\.(pfx|p12)$/i;
const CERTIFICATES_KEY = ['certificates'] as const;

function UploadForm() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [fileVersion, setFileVersion] = useState(0);

  const upload = useMutation<CertificateView, ApiError, { file: File; password: string }>({
    mutationFn: (input) => {
      const form = new FormData();
      form.append('file', input.file);
      form.append('password', input.password);
      return apiUpload<CertificateView>('/certificates', form);
    },
    onSuccess: async () => {
      toast.show(t('certificates.uploaded'));
      setFile(null);
      setFileVersion((v) => v + 1);
      await queryClient.invalidateQueries({ queryKey: CERTIFICATES_KEY });
    },
    onError: (err) => setFailure(err.message),
    // The password must not outlive the request, whatever the outcome.
    onSettled: () => setPassword(''),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    const badFile = !file || !CERT_FILE.test(file.name);
    setFileError(badFile ? t('certificates.error.file') : null);
    setPasswordError(password ? null : t('certificates.error.password'));
    if (badFile || !password || !file) return;
    upload.mutate({ file, password });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3 md:grid-cols-3">
      <Input
        key={fileVersion}
        label={t('certificates.file')}
        type="file"
        accept=".pfx,.p12"
        error={fileError}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <Input
        label={t('certificates.password')}
        type="password"
        autoComplete="off"
        value={password}
        error={passwordError}
        onChange={(e) => setPassword(e.target.value)}
      />
      <div className="flex items-end">
        <Button type="submit" loading={upload.isPending}>
          {upload.isPending ? t('certificates.uploading') : t('certificates.upload')}
        </Button>
      </div>
      {failure ? (
        <p role="alert" className="text-sm text-status-danger-fg md:col-span-3">
          {failure}
        </p>
      ) : null}
    </form>
  );
}

export function CertificatesPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const now = useNow(true, 60_000);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const { data, error } = useQuery({
    queryKey: CERTIFICATES_KEY,
    queryFn: () => apiGet<ListResponse<CertificateView>>('/certificates'),
  });
  const remove = useMutation<void, ApiError, string>({
    mutationFn: (id) => apiSend('DELETE', `/certificates/${id}`),
    onSuccess: async () => {
      toast.show(t('certificates.deleted'));
      setConfirmingId(null);
      await queryClient.invalidateQueries({ queryKey: CERTIFICATES_KEY });
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  const columns: TableColumn<CertificateView>[] = [
    { key: 'holder', header: t('certificates.col.holder'), render: (c) => c.commonName },
    {
      key: 'document',
      header: t('certificates.col.document'),
      render: (c) =>
        c.holderType === 'PJ' && c.cnpjBase
          ? formatCnpjBase(c.cnpjBase)
          : c.cpf
            ? formatCpf(c.cpf)
            : t('common.dash'),
    },
    { key: 'validTo', header: t('certificates.col.validTo'), render: (c) => formatDate(c.validTo) },
    {
      key: 'status',
      header: t('certificates.col.status'),
      render: (c) => {
        const expiry = certificateExpiry(c.validTo, now);
        return (
          <div className="flex flex-wrap gap-1">
            <Badge variant={expiry.variant} dot>
              {expiry.label}
            </Badge>
            {c.companiesCount > 0 ? (
              <Badge variant="neutral">{t('certificates.inUse')}</Badge>
            ) : null}
          </div>
        );
      },
    },
  ];
  if (isAdmin) {
    columns.push({
      key: 'actions',
      header: t('certificates.col.actions'),
      align: 'right',
      render: (c) => {
        if (c.companiesCount > 0) return null;
        if (confirmingId === c.id) {
          return (
            <Button
              size="sm"
              className="bg-status-danger-fg text-white"
              loading={remove.isPending}
              onClick={() => remove.mutate(c.id)}
            >
              {t('certificates.confirmDelete')}
            </Button>
          );
        }
        return (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('certificates.deleteOf', { name: c.commonName })}
            onClick={() => setConfirmingId(c.id)}
          >
            {t('certificates.delete')}
          </Button>
        );
      },
    });
  }

  return (
    <>
      <Header title={t('certificates.title')} subtitle={t('certificates.subtitle')} />
      <div className="mt-6 space-y-6">
        {isAdmin ? (
          <Card title={t('certificates.uploadTitle')}>
            <UploadForm />
          </Card>
        ) : null}
        {error ? (
          <p role="alert" className="text-status-danger-fg">
            {error.message}
          </p>
        ) : null}
        <Card>
          <Table
            caption={t('certificates.table')}
            columns={columns}
            rows={data?.items ?? []}
            rowKey={(c) => c.id}
            emptyMessage={t('certificates.empty')}
          />
        </Card>
      </div>
    </>
  );
}
