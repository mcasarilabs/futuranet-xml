import { t } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { Card } from '../../../shared/ui/Card';
import { AccessKeyLookupForm } from './AccessKeyLookupForm';

export function QuickLookupCard() {
  const { selectedCompanyId, companies } = useCompanySelection();
  const companyId = selectedCompanyId ?? (companies.length === 1 ? companies[0]!.id : null);
  return (
    <Card title={t('lookup.quick.title')}>
      <AccessKeyLookupForm
        companyId={companyId}
        blockedMessage={companyId ? null : t('lookup.selectCompany')}
      />
    </Card>
  );
}
