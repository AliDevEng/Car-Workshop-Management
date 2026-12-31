'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useRef } from 'react';
import {
  bookingsSearch,
  parseBookingsUrl,
  type BookingsUrl,
} from '@/lib/admin/admin-urls';
import { stopGuarding } from '@/lib/admin/leave-guard';

/** What can be open beside the calendar. */
type OpenItem = Pick<
  BookingsUrl,
  'bookingId' | 'requestId' | 'ny' | 'customerId' | 'vehicleId'
>;

const NOTHING_OPEN: OpenItem = {
  bookingId: undefined,
  requestId: undefined,
  ny: false,
  customerId: undefined,
  vehicleId: undefined,
};

/**
 * The planning page's state, which is its address and nothing else: a reload,
 * Back and a pasted link show the same view, day, filter and open record.
 *
 * Moving around the calendar replaces the address, so Back leaves the page
 * instead of walking through every week looked at. Opening a record adds to the
 * history, so Back closes it, which on a phone is how a full-screen surface is
 * expected to close.
 */
export function usePlanningUrl() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const url = parseBookingsUrl(Object.fromEntries(searchParams));
  // Whether the entry before this one is the same page with nothing open.
  const openedHere = useRef(false);

  function write(
    next: Partial<BookingsUrl>,
    how: 'pushState' | 'replaceState',
  ): void {
    // Shallow: the server has nothing new to render.
    window.history[how](
      null,
      '',
      `${pathname}${bookingsSearch({ ...url, ...NOTHING_OPEN, ...next })}`,
    );
    openedHere.current = how === 'pushState';
  }

  return {
    url,
    /** Changes the view, and closes whatever is open. */
    change: (next: Partial<BookingsUrl>): void => {
      write(next, 'replaceState');
    },
    open: (item: Partial<BookingsUrl>): void => {
      write(item, 'pushState');
    },
    close: (): void => {
      if (openedHere.current) {
        openedHere.current = false;
        // Closing was the decision; Back must not ask about it again.
        stopGuarding();
        window.history.back();
        return;
      }
      write({}, 'replaceState');
    },
  };
}
