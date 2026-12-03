import { useEffect, useState } from 'react';

const readNow = (): number => Date.now();

/** Epoch ms that re-renders the caller every `intervalMs` while `enabled`. */
export function useNow(enabled = true, intervalMs = 1000): number {
  const [now, setNow] = useState(readNow);
  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => setNow(readNow()), intervalMs);
    return () => clearInterval(id);
  }, [enabled, intervalMs]);
  return now;
}
