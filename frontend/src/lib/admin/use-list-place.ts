'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { readListPlace } from './work-order-return';

function subscribe(): () => void {
  // Written only while the list is on screen, never while it is read here.
  return () => undefined;
}

/** The search the order list was left with, or null when it was not open. */
export function useListSearch(userId: string): string | null {
  const read = useCallback(
    () => readListPlace(window.sessionStorage, userId)?.search ?? null,
    [userId],
  );
  return useSyncExternalStore(subscribe, read, () => null);
}
