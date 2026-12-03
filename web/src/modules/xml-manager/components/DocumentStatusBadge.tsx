import type { DocumentListItem } from '../../../shared/api/types';
import { Badge } from '../../../shared/ui/Badge';
import { documentStatus } from './document-status';

export function DocumentStatusBadge({ document }: { document: DocumentListItem }) {
  const { label, variant } = documentStatus(document);
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}
