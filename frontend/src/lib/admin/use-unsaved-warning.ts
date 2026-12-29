import { useEffect } from 'react';

const QUESTION = 'Du har ändringar som inte är sparade. Lämna sidan ändå?';

/**
 * Warns before unsaved edits are thrown away: on reload and tab close through
 * `beforeunload`, and on an in-app link, which the App Router follows without
 * unloading anything.
 */
export function useUnsavedWarning(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const link = target.closest('a[href]');
      if (link === null || link.getAttribute('target') === '_blank') {
        return;
      }
      if (!window.confirm(QUESTION)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);
}
