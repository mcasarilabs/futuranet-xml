import { useState, type FormEvent } from 'react';
import { t } from '../../../shared/messages';
import { usePeriod } from '../../../shared/selection/PeriodProvider';
import { Button } from '../../../shared/ui/Button';
import { Input, Select } from '../../../shared/ui/Input';

export interface FilterForm {
  /** null = follow the global period */
  from: string | null;
  to: string | null;
  chNFe: string;
  emitter: string;
  type: '' | 'procNfe' | 'resNfe' | 'events';
  situation: '' | '1' | '2' | '3';
}

export const EMPTY_FILTER_FORM: FilterForm = {
  from: null,
  to: null,
  chNFe: '',
  emitter: '',
  type: '',
  situation: '',
};

export function DocumentFilters(props: {
  value: FilterForm;
  onApply(f: FilterForm): void;
  onClear(): void;
}) {
  const period = usePeriod();
  const [draft, setDraft] = useState<FilterForm>(props.value);
  const set = <K extends keyof FilterForm>(key: K, value: FilterForm[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    props.onApply(draft);
  }
  function onClear() {
    setDraft(EMPTY_FILTER_FORM);
    props.onClear();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Input
        label={t('explorer.filter.from')}
        type="date"
        value={draft.from ?? period.from}
        onChange={(e) => set('from', e.target.value)}
      />
      <Input
        label={t('explorer.filter.to')}
        type="date"
        value={draft.to ?? period.to}
        onChange={(e) => set('to', e.target.value)}
      />
      <Input
        label={t('explorer.filter.chNFe')}
        value={draft.chNFe}
        onChange={(e) => set('chNFe', e.target.value)}
      />
      <Input
        label={t('explorer.filter.emitter')}
        value={draft.emitter}
        onChange={(e) => set('emitter', e.target.value)}
      />
      <Select
        label={t('explorer.filter.type')}
        value={draft.type}
        onChange={(e) => set('type', e.target.value as FilterForm['type'])}
        options={[
          { value: '', label: t('explorer.type.all') },
          { value: 'procNfe', label: t('explorer.type.procNfe') },
          { value: 'resNfe', label: t('explorer.type.resNfe') },
          { value: 'events', label: t('explorer.type.events') },
        ]}
      />
      <Select
        label={t('explorer.filter.situation')}
        value={draft.situation}
        onChange={(e) => set('situation', e.target.value as FilterForm['situation'])}
        options={[
          { value: '', label: t('explorer.situation.all') },
          { value: '1', label: t('document.status.authorized') },
          { value: '2', label: t('document.status.denied') },
          { value: '3', label: t('document.status.canceled') },
        ]}
      />
      <div className="flex items-end gap-2 md:col-span-3 xl:col-span-6">
        <Button type="submit">{t('explorer.filter.apply')}</Button>
        <Button type="button" variant="secondary" onClick={onClear}>
          {t('explorer.filter.clear')}
        </Button>
      </div>
    </form>
  );
}
