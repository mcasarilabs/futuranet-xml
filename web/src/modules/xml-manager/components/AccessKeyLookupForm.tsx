import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { AccessKeyLookupResult } from '../../../shared/api/types';
import { formatAccessKey } from '../../../shared/format';
import { isValidAccessKey, normalizeDigits } from '../../../shared/ids';
import { t, type MessageKey } from '../../../shared/messages';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { useToast } from '../../../shared/ui/Toast';
import { useAccessKeyLookup } from '../api';
import { XM_PATHS } from '../paths';

export function validateAccessKey(digits: string): MessageKey | null {
  if (digits.length !== 44) return 'lookup.error.length';
  if (!isValidAccessKey(digits)) return 'lookup.error.checkDigit';
  return null;
}

export function AccessKeyLookupForm(props: {
  companyId: string | null;
  blockedMessage?: string | null;
}) {
  const toast = useToast();
  const lookup = useAccessKeyLookup(props.companyId ?? '');
  const [digits, setDigits] = useState('');
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
  const [result, setResult] = useState<AccessKeyLookupResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const invalid = validateAccessKey(digits);
    setErrorKey(invalid);
    setResult(null);
    setFailure(null);
    if (invalid || !props.companyId) return;
    lookup.mutate(digits, {
      onSuccess: (res) => {
        setResult(res);
        if (res.status === 'FOUND') toast.show(t('lookup.found'));
      },
      onError: (err) => setFailure(err.message),
    });
  }

  const blocked = !props.companyId || Boolean(props.blockedMessage);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label={t('lookup.input.label')}
            placeholder={t('lookup.input.placeholder')}
            inputMode="numeric"
            maxLength={54}
            value={formatAccessKey(digits)}
            error={errorKey ? t(errorKey) : null}
            onChange={(e) => setDigits(normalizeDigits(e.target.value).slice(0, 44))}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={blocked} loading={lookup.isPending}>
          {lookup.isPending ? t('lookup.submitting') : t('lookup.submit')}
        </Button>
      </div>
      {props.blockedMessage ? (
        <p className="text-sm text-slate-600">{props.blockedMessage}</p>
      ) : null}
      {result?.status === 'FOUND' ? (
        <Link
          to={`${XM_PATHS.explorer}?documentId=${result.documentId}`}
          className="text-sm font-medium text-primary hover:underline"
        >
          {t('lookup.openDocument')}
        </Link>
      ) : null}
      {result?.status === 'NOT_FOUND' ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {result.message}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {failure}
        </p>
      ) : null}
    </form>
  );
}
