'use client';

import { SearchIcon, XIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SEARCH_RESULT_TYPE_LABELS,
  searchResponseSchema,
  type SearchResult,
} from 'shared';
import { useCurrentUser } from '@/components/admin/current-user';
import { SearchResultGroup } from '@/components/admin/global-search-results';
import { ErrorState } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { confirmLeaving } from '@/lib/admin/leave-guard';
import {
  readRecentSearches,
  rememberSearchResult,
} from '@/lib/admin/recent-searches';
import {
  groupSearchResults,
  searchResultHref,
} from '@/lib/admin/search-results';
import { apiFetch, ApiError } from '@/lib/api';

/**
 * The last answer and the query it belongs to. Loading and failure are read
 * from it, so neither can outlive the text it was about.
 */
interface SearchOutcome {
  readonly query: string;
  readonly results: readonly SearchResult[];
  readonly error: ApiError | null;
}

const NO_OUTCOME: SearchOutcome = { query: '', results: [], error: null };

export function GlobalSearch() {
  const { id: userId } = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<SearchOutcome>(NO_OUTCOME);
  const [recent, setRecent] = useState<readonly SearchResult[]>([]);
  const resultButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const router = useRouter();

  const openSearch = useCallback((): void => {
    setRecent(readRecentSearches(window.localStorage, userId));
    setOpen(true);
  }, [userId]);

  useEffect(() => {
    function openFromShortcut(event: KeyboardEvent): void {
      const target = event.target;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if (isTyping) {
        return;
      }

      if (
        event.key === '/' ||
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')
      ) {
        event.preventDefault();
        openSearch();
      }
    }

    document.addEventListener('keydown', openFromShortcut);
    return () => {
      document.removeEventListener('keydown', openFromShortcut);
    };
  }, [openSearch]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: trimmed });
      void apiFetch(`/search?${params.toString()}`, searchResponseSchema)
        .then((response) => {
          if (!cancelled) {
            setOutcome({
              query: trimmed,
              results: response.results,
              error: null,
            });
          }
        })
        .catch((caught: unknown) => {
          if (!cancelled) {
            setOutcome({
              query: trimmed,
              results: [],
              error:
                caught instanceof ApiError
                  ? caught
                  : ApiError.invalidResponse('Sökningen kunde inte visas.'),
            });
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  function changeQuery(next: string): void {
    setQuery(next);
    if (next.trim().length === 0) {
      // A new search must not begin with the rows of the one just cleared.
      setOutcome(NO_OUTCOME);
    }
  }

  function openResult(result: SearchResult): void {
    if (!confirmLeaving()) {
      setOpen(false);
      return;
    }
    rememberSearchResult(window.localStorage, userId, result);
    setOpen(false);
    changeQuery('');
    router.push(searchResultHref(result));
  }

  const shownRecent = query.trim().length === 0;
  const rows = shownRecent ? recent : outcome.results;
  // Enter opens the first row, so it must wait for the rows of what was typed:
  // `AO-2026-0012` must not open the first hit for `AO-2026-001`.
  const rowsAreCurrent = shownRecent || outcome.query === query.trim();
  const error = !shownRecent && rowsAreCurrent ? outcome.error : null;

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        /*
         * Full width below `sm`, not the 44 px icon it used to be. That
         * compromise existed because the header also carried the logout label
         * and then the logo; F13 moved the account block to the rail foot and
         * the mobile logo is gone (`admin-shell.tsx`), so the whole bar is
         * the search field — which is what the header is *for* on a phone,
         * where reg-nr lookup is the one thing nobody wants to navigate to.
         */
        className="min-w-0 shrink justify-start text-muted-foreground max-sm:h-11 max-sm:w-full md:w-[340px]"
        onClick={() => {
          openSearch();
        }}
      >
        <SearchIcon aria-hidden="true" />
        <span className="truncate">Sök kund, fordon eller order</span>
        <kbd className="ml-auto hidden rounded-sharp border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground md:inline">
          /
        </kbd>
      </Button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            openSearch();
            return;
          }
          setOpen(false);
        }}
      >
        <DialogContent
          className="top-20 max-h-[min(680px,calc(100dvh-4rem))] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-2xl"
          showCloseButton={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
          }}
        >
          <div className="flex items-center gap-2 border-b border-border p-3">
            <SearchIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            <DialogTitle className="sr-only">Sök</DialogTitle>
            <DialogDescription className="sr-only">
              Sök efter kunder, fordon, artiklar, arbetsordrar och offerter.
            </DialogDescription>
            <Input
              autoFocus
              value={query}
              onChange={(event) => {
                changeQuery(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (rowsAreCurrent && rows[0] !== undefined) {
                    openResult(rows[0]);
                  }
                  return;
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  if (rows.length > 0) {
                    resultButtonRefs.current[0]?.focus();
                  }
                }
              }}
              placeholder="Sök på namn, telefon, regnr eller nummer"
              className="border-0 px-0 focus-visible:border-transparent"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setOpen(false);
              }}
            >
              <XIcon aria-hidden="true" />
              <span className="sr-only">Stäng sök</span>
            </Button>
          </div>

          <div
            className="max-h-[540px] overflow-y-auto p-2"
            aria-busy={!rowsAreCurrent}
          >
            {error === null ? null : (
              <ErrorState
                message={error.message}
                className="py-8"
                {...(error.requestId === undefined
                  ? {}
                  : { requestId: error.requestId })}
              />
            )}

            {/* The previous rows stay while the next answer is on its way. */}
            {!rowsAreCurrent && rows.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                Söker...
              </p>
            ) : null}

            {shownRecent && recent.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                Senaste träffar visas här när du har öppnat något.
              </p>
            ) : null}

            {error === null &&
            !shownRecent &&
            rowsAreCurrent &&
            rows.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                Inget matchar sökningen. Arbetsordrar och offerter hittas på
                sitt nummer.
              </p>
            ) : null}

            {shownRecent && recent.length > 0 ? (
              <SearchResultGroup
                title="Senast öppnade"
                showStatus={false}
                results={recent}
                onOpen={openResult}
                buttonRefs={resultButtonRefs}
              />
            ) : null}

            {shownRecent
              ? null
              : groupSearchResults(outcome.results).map((group) => (
                  <SearchResultGroup
                    key={group.type}
                    title={SEARCH_RESULT_TYPE_LABELS[group.type]}
                    results={group.results}
                    offset={group.offset}
                    onOpen={openResult}
                    buttonRefs={resultButtonRefs}
                  />
                ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
