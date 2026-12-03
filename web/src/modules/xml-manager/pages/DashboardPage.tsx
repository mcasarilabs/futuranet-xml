import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Header } from '../../../shared/layout/Header';
import { t } from '../../../shared/messages';
import { Button } from '../../../shared/ui/Button';
import { useDashboard } from '../api';
import { CompanyStatusPanel } from '../components/CompanyStatusPanel';
import { DailyCaptureChart } from '../components/DailyCaptureChart';
import { ImportXmlDialog } from '../components/ImportXmlDialog';
import { KpiCards } from '../components/KpiCards';
import { LatestDocumentsTable } from '../components/LatestDocumentsTable';
import { QuickLookupCard } from '../components/QuickLookupCard';
import { SyncStateDrawer } from '../components/SyncStateDrawer';

export function DashboardPage() {
  const { data, error, isPending } = useDashboard();
  const [importOpen, setImportOpen] = useState(false);
  const [syncCompanyId, setSyncCompanyId] = useState<string | null>(null);

  return (
    <>
      <Header
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        action={
          <Button
            aria-haspopup="dialog"
            aria-expanded={importOpen}
            onClick={() => setImportOpen(true)}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('import.title')}
          </Button>
        }
      />
      <div className="mt-6 space-y-6">
        {isPending ? <p>{t('shell.loading')}</p> : null}
        {error ? (
          <p role="alert" className="text-status-danger-fg">
            {error.message}
          </p>
        ) : null}
        {data ? (
          <>
            <KpiCards kpis={data.kpis} daily={data.daily} />
            <div className="grid gap-6 xl:grid-cols-3">
              <div className="xl:col-span-2">
                <DailyCaptureChart series={data.daily} />
              </div>
              <div className="space-y-6">
                <QuickLookupCard />
                <CompanyStatusPanel
                  rows={data.companies}
                  events={data.latestEvents}
                  selectedId={syncCompanyId}
                  onSelect={setSyncCompanyId}
                />
              </div>
            </div>
            <LatestDocumentsTable documents={data.latestDocuments} />
          </>
        ) : null}
      </div>
      <ImportXmlDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <SyncStateDrawer companyId={syncCompanyId} onClose={() => setSyncCompanyId(null)} />
    </>
  );
}
