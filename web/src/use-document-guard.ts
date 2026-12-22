import { useCallback, useState } from 'react';

export interface DocumentGuard {
  /** Whether a replacement is waiting for an answer about unsaved work. */
  pending: boolean;
  /** Runs `replace` now, or first asks what to do with unsaved work. */
  guard: (replace: () => void) => void;
  /** Drops the unsaved work and carries on. */
  proceed: () => void;
  /** Leaves everything as it was. */
  cancel: () => void;
  /** Hands over the waiting replacement so it can run after a save. */
  take: () => (() => void) | null;
}

/**
 * Every command that replaces the open document goes through here. Replacing it
 * clears the undo history and the recovery copy, so it cannot be taken back.
 */
export function useDocumentGuard(atRisk: boolean): DocumentGuard {
  const [waiting, setWaiting] = useState<{ replace: () => void } | null>(null);
  const guard = useCallback((replace: () => void) => {
    if (atRisk) setWaiting({ replace });
    else replace();
  }, [atRisk]);
  const cancel = useCallback(() => setWaiting(null), []);
  const take = useCallback(() => {
    setWaiting(null);
    return waiting?.replace ?? null;
  }, [waiting]);
  const proceed = useCallback(() => { take()?.(); }, [take]);
  return { pending: waiting !== null, guard, proceed, cancel, take };
}
