import { t } from '../../../shared/messages';
import { Drawer } from '../../../shared/ui/Drawer';
import { XmlImportForm } from './XmlImportForm';

export function ImportXmlDialog(props: { open: boolean; onClose(): void }) {
  return (
    <Drawer open={props.open} title={t('import.title')} onClose={props.onClose}>
      <XmlImportForm />
    </Drawer>
  );
}
