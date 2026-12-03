import { Link } from 'react-router';
import { t } from '../../../shared/messages';
import { Card } from '../../../shared/ui/Card';
import { XM_PATHS } from '../paths';
import { XmlImportForm } from './XmlImportForm';

export function XmlImportExportSection() {
  return (
    <Card title={t('settings.importExport.title')}>
      <div className="space-y-4">
        <XmlImportForm />
        <p className="text-sm text-slate-600">{t('settings.export.help')}</p>
        <Link to={XM_PATHS.explorer} className="text-sm font-medium text-primary hover:underline">
          {t('settings.export.link')}
        </Link>
      </div>
    </Card>
  );
}
