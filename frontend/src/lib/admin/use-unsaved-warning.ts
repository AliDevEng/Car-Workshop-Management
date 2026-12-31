import { useEffect } from 'react';
import {
  confirmLeaving,
  guardPage,
  type GuardOptions,
} from '@/lib/admin/leave-guard';

/** Whether a click makes the App Router leave this page in this tab. */
function leavesPage(event: MouseEvent): boolean {
  const link =
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>('a[href]')
      : null;
  if (
    link === null ||
    event.button !== 0 ||
    // The browser opens a new tab or window, or downloads.
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    link.hasAttribute('download') ||
    (link.target !== '' && link.target !== '_self')
  ) {
    return false;
  }
  // Another origin unloads the page, which `beforeunload` asks about, and
  // `tel:` or `mailto:` opens another program.
  return (
    link.origin === window.location.origin &&
    link.pathname !== window.location.pathname
  );
}

/**
 * Warns before unsaved edits are thrown away: on reload and tab close through
 * `beforeunload`, and on an in-app link, the search or the browser's back and
 * forward buttons, which the App Router follows without unloading anything.
 */
export function useUnsavedWarning(
  isDirty: boolean,
  { guardsQuery = false }: GuardOptions = {},
): void {
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const release = guardPage({ guardsQuery });
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (leavesPage(event) && !confirmLeaving()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      release();
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty, guardsQuery]);
}
