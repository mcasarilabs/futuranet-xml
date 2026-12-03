import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiGet, apiSend, type ApiError } from '../api/client';
import type {
  CertificateView,
  CompanyRegistryData,
  CompanyView,
  CreateCompanyRequest,
  Environment,
  ListResponse,
} from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { formatCnpj, formatDate } from '../format';
import { isValidCnpj, normalizeDigits } from '../ids';
import { Header } from '../layout/Header';
import { t } from '../messages';
import { useCompanySelection } from '../selection/CompanySelectionProvider';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input, Select } from '../ui/Input';
import { Table, type TableColumn } from '../ui/Table';
import { useToast } from '../ui/Toast';

const kindLabel = (isHeadOffice: boolean) =>
  isHeadOffice ? t('company.headOffice') : t('company.branch');
const environmentLabel = (env: Environment) =>
  env === 1 ? t('companies.environment.production') : t('companies.environment.homologation');

const COLUMNS: TableColumn<CompanyView>[] = [
  { key: 'cnpj', header: t('companies.col.cnpj'), render: (c) => formatCnpj(c.cnpj) },
  { key: 'name', header: t('companies.col.name'), render: (c) => c.legalName },
  { key: 'kind', header: t('companies.col.kind'), render: (c) => kindLabel(c.isHeadOffice) },
  {
    key: 'env',
    header: t('companies.col.environment'),
    render: (c) => environmentLabel(c.environment),
  },
  {
    key: 'active',
    header: t('companies.col.active'),
    render: (c) => (
      <Badge variant={c.active ? 'success' : 'neutral'} dot>
        {c.active ? t('companies.active') : t('companies.inactive')}
      </Badge>
    ),
  },
];

function addressLine(r: CompanyRegistryData): string {
  const a = r.address;
  return [a.street, a.number, a.complement, a.district].filter(Boolean).join(', ');
}

function NewCompanyForm({ onSaved }: { onSaved(): void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const certificates = useQuery({
    queryKey: ['certificates'],
    queryFn: () => apiGet<ListResponse<CertificateView>>('/certificates'),
  });

  const [cnpjText, setCnpjText] = useState('');
  const [cnpjError, setCnpjError] = useState<string | null>(null);
  const [registry, setRegistry] = useState<CompanyRegistryData | null>(null);
  const [manual, setManual] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [uf, setUf] = useState('');
  const [lookupFailure, setLookupFailure] = useState<string | null>(null);
  const [environment, setEnvironment] = useState<Environment>(1);
  const [certificateId, setCertificateId] = useState('');
  const [certificateError, setCertificateError] = useState<string | null>(null);
  const [nsuText, setNsuText] = useState('');
  const [nsuError, setNsuError] = useState<string | null>(null);
  const [saveFailure, setSaveFailure] = useState<string | null>(null);

  const digits = normalizeDigits(cnpjText);
  const lookup = useMutation<CompanyRegistryData, ApiError, string>({
    mutationFn: (cnpj) => apiSend<CompanyRegistryData>('POST', '/companies/lookup', { cnpj }),
  });
  const save = useMutation<CompanyView, ApiError, CreateCompanyRequest>({
    mutationFn: (body) => apiSend<CompanyView>('POST', '/companies', body),
    onSuccess: async () => {
      toast.show(t('companies.saved'));
      await queryClient.invalidateQueries({ queryKey: ['companies'] });
      onSaved();
    },
    onError: (err) => setSaveFailure(err.message),
  });

  const compatible = (certificates.data?.items ?? []).filter(
    (c) => c.holderType === 'PJ' && digits.length === 14 && c.cnpjBase === digits.slice(0, 8),
  );
  const readOnly = !manual;

  function onLookup() {
    setLookupFailure(null);
    setManual(false);
    if (!isValidCnpj(digits)) {
      setCnpjError(t('companies.cnpjInvalid'));
      return;
    }
    setCnpjError(null);
    lookup.mutate(digits, {
      onSuccess: (data) => {
        setRegistry(data);
        setLegalName(data.legalName);
        setTradeName(data.tradeName ?? '');
        setUf(data.address.uf ?? '');
      },
      onError: (err) => {
        setRegistry(null);
        setManual(true);
        setLookupFailure(err.message);
      },
    });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaveFailure(null);
    const nsuInvalid = !/^\d{0,15}$/.test(nsuText);
    setNsuError(nsuInvalid ? t('companies.initialUltNsu.invalid') : null);
    let nextCnpjError: string | null = null;
    if (!isValidCnpj(digits)) nextCnpjError = t('companies.cnpjInvalid');
    else if (!legalName.trim()) nextCnpjError = t('companies.lookupFirst');
    setCnpjError(nextCnpjError);
    const noCertificate = !certificateId;
    setCertificateError(noCertificate ? t('companies.certificateRequired') : null);
    if (nsuInvalid || nextCnpjError || noCertificate) return;
    save.mutate({
      cnpj: digits,
      environment,
      certificateId,
      initialUltNsu: nsuText === '' ? 0 : Number(nsuText),
      legalName: legalName.trim(),
      tradeName: tradeName.trim() || null,
      uf: uf.trim().toUpperCase(),
    });
  }

  const readonlyValue = (value: string | undefined) => value ?? '';
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label={t('companies.cnpj')}
            inputMode="numeric"
            value={digits.length === 14 ? formatCnpj(digits) : cnpjText}
            error={cnpjError}
            onChange={(e) => setCnpjText(e.target.value)}
          />
        </div>
        <Button type="button" variant="secondary" loading={lookup.isPending} onClick={onLookup}>
          {lookup.isPending ? t('companies.lookingUp') : t('companies.lookup')}
        </Button>
      </div>
      {lookupFailure ? (
        <div className="space-y-1">
          <p role="alert" className="text-sm text-status-danger-fg">
            {lookupFailure}
          </p>
          <p className="text-sm text-slate-600">{t('companies.registry.manual')}</p>
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Input
          label={t('companies.registry.legalName')}
          value={legalName}
          readOnly={readOnly}
          onChange={(e) => setLegalName(e.target.value)}
        />
        <Input
          label={t('companies.registry.tradeName')}
          value={tradeName}
          readOnly={readOnly}
          onChange={(e) => setTradeName(e.target.value)}
        />
        <Input
          label={t('companies.registry.status')}
          value={readonlyValue(registry?.registrationStatus ?? undefined)}
          readOnly
        />
        <Input
          label={t('companies.registry.legalNature')}
          value={readonlyValue(registry?.legalNature ?? undefined)}
          readOnly
        />
        <Input
          label={t('companies.registry.size')}
          value={readonlyValue(registry?.companySize ?? undefined)}
          readOnly
        />
        <Input
          label={t('companies.registry.kind')}
          value={registry ? kindLabel(registry.isHeadOffice ?? digits.slice(8, 12) === '0001') : ''}
          readOnly
        />
        <Input
          label={t('companies.registry.mainCnae')}
          value={
            registry?.mainCnae ? `${registry.mainCnae.code} - ${registry.mainCnae.description}` : ''
          }
          readOnly
        />
        <Input
          label={t('companies.registry.address')}
          value={registry ? addressLine(registry) : ''}
          readOnly
        />
        <Input
          label={t('companies.registry.city')}
          value={readonlyValue(registry?.address.city ?? undefined)}
          readOnly
        />
        <Input
          label={t('companies.registry.uf')}
          value={uf}
          readOnly={readOnly}
          maxLength={2}
          onChange={(e) => setUf(e.target.value)}
        />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Select
          label={t('companies.environment')}
          value={String(environment)}
          onChange={(e) => setEnvironment(Number(e.target.value) === 2 ? 2 : 1)}
          options={[
            { value: '1', label: t('companies.environment.production') },
            { value: '2', label: t('companies.environment.homologation') },
          ]}
        />
        <Select
          label={t('companies.certificate')}
          value={certificateId}
          error={certificateError}
          hint={compatible.length === 0 ? t('companies.certificate.none') : undefined}
          onChange={(e) => setCertificateId(e.target.value)}
          options={[
            { value: '', label: t('companies.certificate.placeholder') },
            ...compatible.map((c) => ({
              value: c.id,
              label: t('companies.certificate.option', {
                name: c.commonName,
                date: formatDate(c.validTo),
              }),
            })),
          ]}
        />
        <Input
          label={t('companies.initialUltNsu')}
          inputMode="numeric"
          value={nsuText}
          error={nsuError}
          hint={t('companies.initialUltNsu.help')}
          onChange={(e) => setNsuText(e.target.value)}
        />
      </div>
      <Button type="submit" loading={save.isPending}>
        {t('companies.save')}
      </Button>
      {saveFailure ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {saveFailure}
        </p>
      ) : null}
    </form>
  );
}

export function CompaniesPage() {
  const { isAdmin } = useAuth();
  const { companies } = useCompanySelection();
  const [formVersion, setFormVersion] = useState(0);
  return (
    <>
      <Header title={t('companies.title')} subtitle={t('companies.subtitle')} />
      <div className="mt-6 space-y-6">
        {isAdmin ? (
          <Card title={t('companies.new')}>
            <NewCompanyForm key={formVersion} onSaved={() => setFormVersion((v) => v + 1)} />
          </Card>
        ) : null}
        <Card>
          <Table
            caption={t('companies.table')}
            columns={COLUMNS}
            rows={companies}
            rowKey={(c) => c.id}
            emptyMessage={t('companies.empty')}
          />
        </Card>
      </div>
    </>
  );
}
