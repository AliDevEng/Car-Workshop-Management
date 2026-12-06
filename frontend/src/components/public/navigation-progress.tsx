'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/** A navigation that never lands (offline, aborted) must not spin forever. */
const GIVE_UP_AFTER_MS = 10_000;

/**
 * Finds the internal link a click was aimed at, or `null` when the click is
 * not a plain in-app navigation (new tab, download, modifier key, other
 * origin, `mailto:`/`tel:`, same page).
 */
function internalTarget(event: MouseEvent, currentPath: string): string | null {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  ) {
    return null;
  }
  const anchor = event.target.closest('a');
  if (
    anchor === null ||
    anchor.hasAttribute('download') ||
    (anchor.target !== '' && anchor.target !== '_self')
  ) {
    return null;
  }
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === currentPath) {
    return null;
  }
  return url.pathname;
}

/**
 * Instant feedback for slow page changes: a thin hi-vis bar across the top of
 * the viewport that starts on click, not when the server answers.
 *
 * It is "loading" while a navigation has been started from the current path
 * and the path has not changed yet, so completion is derived from the router
 * rather than tracked with a second source of truth. The CSS holds back the
 * first 120 ms, so a navigation that is already cached shows nothing at all.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const [startedFrom, setStartedFrom] = useState<string | null>(null);
  const loading = startedFrom !== null && startedFrom === pathname;

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (internalTarget(event, pathname) !== null) {
        setStartedFrom(pathname);
      }
    };
    // Capture phase: Next's <Link> calls preventDefault() while the event
    // bubbles, so a bubbling listener would see every link as already handled.
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
    };
  }, [pathname]);

  useEffect(() => {
    if (!loading) return undefined;
    const timer = window.setTimeout(() => {
      setStartedFrom(null);
    }, GIVE_UP_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loading]);

  return (
    <div
      aria-hidden="true"
      className="nav-progress"
      data-state={loading ? 'loading' : 'idle'}
    >
      <span className="nav-progress-bar" />
    </div>
  );
}
