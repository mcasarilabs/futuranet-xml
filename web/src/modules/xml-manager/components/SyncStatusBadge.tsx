import { useNow } from '../../../shared/use-now';
import { Badge } from '../../../shared/ui/Badge';
import { syncStatusPresentation, type SyncTiming } from './sync-status';

export function SyncStatusBadge({ state }: { state: SyncTiming }) {
  const hasCountdown =
    state.distNotBefore !== null || state.lockedUntil !== null || state.backoffUntil !== null;
  const now = useNow(hasCountdown);
  const { label, variant } = syncStatusPresentation(state, now);
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}
