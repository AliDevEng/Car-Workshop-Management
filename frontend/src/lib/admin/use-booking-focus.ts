'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { bookingElementId } from './booking-label';

const HASH = /^#booking-(.+)$/;

/**
 * Takes the keyboard and the eye to one booking once it is on screen: the one
 * a `#booking-…` link names, or the one just saved (F13.6.5).
 *
 * `isSettled` is when the page has what it will show and nothing covers it. A
 * booking that is loaded but not drawn, because it is behind `+4 bokningar` or
 * further down the queue, is handed to `onHidden`.
 */
export function useBookingFocus({
  isSettled,
  fallback,
  onHidden,
}: {
  readonly isSettled: boolean;
  readonly fallback: RefObject<HTMLElement | null>;
  readonly onHidden: (bookingId: string) => void;
}): (bookingId: string | null) => void {
  const wanted = useRef<{ id: string | null; isLink: boolean } | null>(null);
  const hasReadHash = useRef(false);

  // After every render: what is wanted is cleared as soon as it is acted on.
  useEffect(() => {
    if (!hasReadHash.current) {
      hasReadHash.current = true;
      const id = HASH.exec(window.location.hash)?.[1];
      if (id !== undefined) {
        wanted.current = { id, isLink: true };
      }
    }
    if (!isSettled || wanted.current === null) {
      return;
    }
    const { id, isLink } = wanted.current;
    wanted.current = null;
    const element =
      id === null ? null : document.getElementById(bookingElementId(id));
    if (element !== null) {
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'center', inline: 'nearest' });
    } else if (isLink && id !== null) {
      onHidden(id);
    } else {
      fallback.current?.focus();
    }
  });

  /** `null` for the heading: what had focus is gone from the page. */
  return (bookingId) => {
    wanted.current = { id: bookingId, isLink: false };
  };
}
