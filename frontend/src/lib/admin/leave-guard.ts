/**
 * Asks before unsaved edits are thrown away by a navigation inside the app.
 * `useUnsavedWarning` says when there is something to lose.
 */

const QUESTION = 'Du har ändringar som inte är sparade. Lämna sidan ändå?';

/** The page holding unsaved edits, and its place in the browser history. */
interface UnsavedPage {
  readonly address: string;
  readonly guardsQuery: boolean;
  readonly index: number | null;
}

let unsavedPage: UnsavedPage | null = null;
let isReturning = false;

/** `null` in a browser without the Navigation API. */
function historyIndex(): number | null {
  return 'navigation' in window
    ? (window.navigation.currentEntry?.index ?? null)
    : null;
}

function currentAddress(guardsQuery: boolean): string {
  const { pathname, search } = window.location;
  return guardsQuery ? `${pathname}${search}` : pathname;
}

export interface GuardOptions {
  /** The form is open because of the query, so changing that leaves it too. */
  readonly guardsQuery?: boolean;
}

/** Guards the current page until the returned function is called. */
export function guardPage({
  guardsQuery = false,
}: GuardOptions = {}): () => void {
  const page = {
    address: currentAddress(guardsQuery),
    guardsQuery,
    index: historyIndex(),
  };
  unsavedPage = page;
  return () => {
    if (unsavedPage === page) {
      unsavedPage = null;
    }
  };
}

/** The unsaved edits have been let go of; nothing is left to ask about. */
export function stopGuarding(): void {
  unsavedPage = null;
}

/**
 * True when the page may be left: nothing is unsaved, or the user agrees to
 * lose it. Call it before navigating from code (`router.push`).
 */
export function confirmLeaving(): boolean {
  return unsavedPage === null || window.confirm(QUESTION);
}

/**
 * The browser's back and forward buttons. The address has already changed when
 * `popstate` fires. Keeping the event from the router leaves the page as it
 * was, and stepping back to where it was restores the address.
 *
 * Only works on a listener added before the router's own, which is why
 * `instrumentation-client.ts` adds it: the router renders the other page, and
 * the form is gone, before the next listener runs.
 */
export function guardPopState(event: PopStateEvent): void {
  if (isReturning) {
    isReturning = false;
    event.stopImmediatePropagation();
    return;
  }
  if (
    unsavedPage === null ||
    currentAddress(unsavedPage.guardsQuery) === unsavedPage.address ||
    confirmLeaving()
  ) {
    return;
  }
  event.stopImmediatePropagation();
  isReturning = true;
  const now = historyIndex();
  // Without a place to compare with, assume the back button.
  window.history.go(
    unsavedPage.index === null || now === null ? 1 : unsavedPage.index - now,
  );
}
