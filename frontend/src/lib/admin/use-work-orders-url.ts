'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import {
  parseWorkOrdersUrl,
  workOrdersSearch,
  type WorkOrdersUrl,
} from '@/lib/admin/admin-urls';

/**
 * The order list's state, which is its address and nothing else: a reload, Back
 * and a pasted link show the same orders.
 *
 * A filter replaces the address, so Back leaves the list instead of undoing one
 * filter at a time. A new page adds to the history, so Back is the page before.
 */
export function useWorkOrdersUrl() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const url = parseWorkOrdersUrl(Object.fromEntries(searchParams));

  function write(
    next: Partial<WorkOrdersUrl>,
    how: 'pushState' | 'replaceState',
  ): void {
    // Shallow: the server has nothing new to render.
    window.history[how](null, '', `${pathname}${workOrdersSearch(next)}`);
  }

  return {
    url,
    /** Starts from the first page again, and lets go of a linked booking. */
    filter: (next: Partial<WorkOrdersUrl>): void => {
      write(
        { ...url, bookingId: undefined, cursors: [], ...next },
        'replaceState',
      );
    },
    showPage: (cursors: readonly string[]): void => {
      write({ ...url, cursors }, 'pushState');
    },
  };
}
