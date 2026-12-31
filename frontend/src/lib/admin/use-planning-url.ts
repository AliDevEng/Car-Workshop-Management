'use client';

import { useSearchParams } from 'next/navigation';
import {
  bookingsSearch,
  NO_NEW_RECORD,
  parseBookingsUrl,
  type BookingsUrl,
  type NewRecordUrl,
} from '@/lib/admin/admin-urls';
import { useAddress } from '@/lib/admin/use-address';

/** What can be open beside the calendar. */
type OpenItem = Pick<BookingsUrl, 'bookingId' | 'requestId'> & NewRecordUrl;

const NOTHING_OPEN: OpenItem = {
  bookingId: undefined,
  requestId: undefined,
  ...NO_NEW_RECORD,
};

/**
 * The planning page's state, which is its address and nothing else: a reload,
 * Back and a pasted link show the same view, day, filter and open record.
 *
 * Moving around the calendar replaces the address, so Back leaves the page
 * instead of walking through every week looked at. Opening a record adds to the
 * history, so Back closes it.
 */
export function usePlanningUrl() {
  const searchParams = useSearchParams();
  const url = parseBookingsUrl(Object.fromEntries(searchParams));
  const address = useAddress();

  function search(next: Partial<BookingsUrl>): string {
    return bookingsSearch({ ...url, ...NOTHING_OPEN, ...next });
  }

  return {
    url,
    /** Changes the view, and closes whatever is open. */
    change: (next: Partial<BookingsUrl>): void => {
      address.write(search(next), 'replaceState');
    },
    open: (item: Partial<BookingsUrl>): void => {
      address.write(search(item), 'pushState');
    },
    close: (): void => {
      address.close(search({}));
    },
  };
}
