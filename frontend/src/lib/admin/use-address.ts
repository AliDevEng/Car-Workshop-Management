'use client';

import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { stopGuarding } from '@/lib/admin/leave-guard';

/**
 * Writes a page's state to its address without asking the server for anything.
 *
 * What is opened adds to the history, so Back closes it, which on a phone is
 * how a full-screen surface is expected to close. `close` then goes back, so
 * that closing with a button leaves no second copy of the page behind.
 */
export function useAddress() {
  const pathname = usePathname();
  // Whether the entry before this one is the same page with nothing open.
  const openedHere = useRef(false);

  function write(search: string, how: 'pushState' | 'replaceState'): void {
    window.history[how](null, '', `${pathname}${search}`);
    openedHere.current = how === 'pushState';
  }

  return {
    write,
    /** `search` is the page without what was open, for an address that was
     * followed here and so has no such page behind it. */
    close: (search: string): void => {
      if (openedHere.current) {
        openedHere.current = false;
        // Closing was the decision; Back must not ask about it again.
        stopGuarding();
        window.history.back();
        return;
      }
      write(search, 'replaceState');
    },
  };
}
