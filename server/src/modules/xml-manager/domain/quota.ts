const WINDOW_MS = 3_600_000;

export interface QuotaDecision {
  allowed: boolean;
  used: number;
  limit: number;
  /** When blocked: the instant at which usage drops below the limit. */
  retryAt: Date | null;
}

/**
 * Rolling one-hour quota for point queries (consNSU + consChNFe). The window is strict:
 * a request started exactly 60 minutes ago no longer counts (design §5.4).
 */
export function decideQuota(startedAtInWindow: Date[], limit: number, now: Date): QuotaDecision {
  const windowStart = now.getTime() - WINDOW_MS;
  const sorted = startedAtInWindow
    .filter((t) => t.getTime() > windowStart)
    .sort((a, b) => a.getTime() - b.getTime());
  const used = sorted.length;
  if (used < limit) return { allowed: true, used, limit, retryAt: null };
  const blocking = sorted[used - limit];
  return {
    allowed: false,
    used,
    limit,
    retryAt: blocking ? new Date(blocking.getTime() + WINDOW_MS) : null,
  };
}
