import { useState, type FormEvent } from 'react';
import type { ImportResult } from '../../../shared/api/types';
import { t, type MessageKey } from '../../../shared/messages';
import { companyOptionLabel } from '../../../shared/selection/company-label';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { Button } from '../../../shared/ui/Button';
import { Input, Select } from '../../../shared/ui/Input';
import { useImportXml } from '../api';

const ACCEPTED = /\.(xml|zip)$/i;

export function XmlImportForm() {
  const { companies, selectedCompanyId } = useCompanySelection();
  const importXml = useImportXml();
  const [companyChoice, setCompanyChoice] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<MessageKey | null>(null);
  const [companyError, setCompanyError] = useState<MessageKey | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const companyId = companyChoice ?? selectedCompanyId ?? '';

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    setFailure(null);
    const nextFileError: MessageKey | null =
      files.length === 0
        ? 'import.error.noFiles'
        : files.some((f) => !ACCEPTED.test(f.name))
          ? 'import.error.extension'
          : null;
    const nextCompanyError: MessageKey | null = companyId ? null : 'import.error.company';
    setFileError(nextFileError);
    setCompanyError(nextCompanyError);
    if (nextFileError || nextCompanyError) return;
    importXml.mutate(
      { companyId, files },
      { onSuccess: setResult, onError: (err) => setFailure(err.message) },
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Select
        label={t('import.company')}
        value={companyId}
        error={companyError ? t(companyError) : null}
        onChange={(e) => setCompanyChoice(e.target.value)}
        options={[
          { value: '', label: t('import.companyPlaceholder') },
          ...companies.map((c) => ({ value: c.id, label: companyOptionLabel(c) })),
        ]}
      />
      <Input
        label={t('import.files')}
        type="file"
        multiple
        accept=".xml,.zip"
        hint={t('import.help')}
        error={fileError ? t(fileError) : null}
        onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
      />
      <Button type="submit" loading={importXml.isPending}>
        {importXml.isPending ? t('import.submitting') : t('import.submit')}
      </Button>
      {result ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium text-slate-900">
            {t('import.result', {
              imported: result.imported,
              duplicates: result.duplicates,
              skipped: result.skipped.length,
            })}
          </p>
          <ul className="list-disc pl-5 text-slate-600">
            {result.skipped.map((s, i) => (
              <li key={`${s.fileName}-${i}`}>
                {t('import.skippedItem', { fileName: s.fileName, message: s.message })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {failure ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {failure}
        </p>
      ) : null}
    </form>
  );
}
