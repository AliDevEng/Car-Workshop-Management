'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Where focus goes when a dialog without a Radix trigger closes.
 *
 * Radix restores focus to its own `DialogTrigger`. A dialog opened from a row,
 * a menu item or an address has none, and focus then lands on `<body>`: the
 * user's place in the page is lost, which only somebody using a keyboard
 * notices.
 *
 * The element is tracked from `focusin` while the dialog is closed rather than
 * read when it opens, because by the time an effect runs Radix has already
 * moved focus. For a dialog that is mounted only while open there has been no
 * event to hear, so the element focused at the first render is used.
 *
 * What the dialog did can remove the control that opened it. `fallback` is
 * where focus goes then.
 */
export function useReturnFocus(
  isOpen: boolean,
  fallback?: RefObject<HTMLElement | null>,
): (event: Event) => void {
  const [opener] = useState<Element | null>(() =>
    typeof document === 'undefined' ? null : document.activeElement,
  );
  const lastFocused = useRef<Element | null>(opener);

  useEffect(() => {
    if (isOpen) {
      return;
    }
    function remember(event: FocusEvent): void {
      if (event.target instanceof HTMLElement) {
        lastFocused.current = event.target;
      }
    }
    document.addEventListener('focusin', remember);
    return () => {
      document.removeEventListener('focusin', remember);
    };
  }, [isOpen]);

  /** For `onCloseAutoFocus`. */
  return (event) => {
    event.preventDefault();
    const focused = document.activeElement;
    // Whoever closed the dialog may already have put focus where it belongs.
    if (focused !== null && focused !== document.body) {
      return;
    }
    const target = lastFocused.current;
    if (target instanceof HTMLElement && target.isConnected) {
      target.focus();
      return;
    }
    fallback?.current?.focus();
  };
}
