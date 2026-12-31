'use client';

import { useSearchParams } from 'next/navigation';
import {
  NO_NEW_RECORD,
  parseWorkOrdersUrl,
  workOrdersSearch,
  type WorkOrdersUrl,
} from '@/lib/admin/admin-urls';
import { useAddress } from '@/lib/admin/use-address';

/**
 * The order list's state, which is its address and nothing else: a reload, Back
 * and a pasted link show the same orders.
 *
 * A filter replaces the address, so Back leaves the list instead of undoing one
 * filter at a time. A new page adds to the history, so Back is the page before,
 * and so does the form for a new order, so Back closes it.
 */
export function useWorkOrdersUrl() {
  const searchParams = useSearchParams();
  const url = parseWorkOrdersUrl(Object.fromEntries(searchParams));
  const address = useAddress();
  const list: WorkOrdersUrl = { ...url, ...NO_NEW_RECORD };

  return {
    url,
    /** The list itself, whether or not the form is open over it. */
    listSearch: workOrdersSearch(list),
    /** Starts from the first page again, and lets go of a linked booking. */
    filter: (next: Partial<WorkOrdersUrl>): void => {
      address.write(
        workOrdersSearch({
          ...list,
          bookingId: undefined,
          cursors: [],
          ...next,
        }),
        'replaceState',
      );
    },
    showPage: (cursors: readonly string[]): void => {
      address.write(workOrdersSearch({ ...list, cursors }), 'pushState');
    },
    openForm: (): void => {
      address.write(workOrdersSearch({ ...list, ny: true }), 'pushState');
    },
    closeForm: (): void => {
      address.close(workOrdersSearch(list));
    },
  };
}
