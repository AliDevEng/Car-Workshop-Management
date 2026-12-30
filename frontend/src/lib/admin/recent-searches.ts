import { idSchema, searchResultSchema, type SearchResult } from 'shared';
import { z } from 'zod';

/**
 * The records last opened from the global search, kept in the browser
 * (ADMIN_PANEL_REDESIGN.md §4.3).
 *
 * They name customers and cars, and a workshop tablet is shared. So the list
 * is stored together with the user it belongs to, anything that belongs to
 * someone else is deleted instead of shown, and signing out clears it.
 */

const STORAGE_KEY = 'mrauto.recentSearches';
const MAX_RECENT = 6;

const storedSchema = z.object({
  userId: idSchema,
  results: z.array(searchResultSchema).max(MAX_RECENT),
});

export type RecentSearchStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>;

/** A browser can refuse storage altogether; the search works without it. */
function attempt<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

function parseStored(raw: string): z.infer<typeof storedSchema> | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = storedSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function clearRecentSearches(storage: RecentSearchStorage): void {
  attempt(() => {
    storage.removeItem(STORAGE_KEY);
  }, undefined);
}

export function readRecentSearches(
  storage: RecentSearchStorage,
  userId: string,
): readonly SearchResult[] {
  const raw = attempt(() => storage.getItem(STORAGE_KEY), null);
  if (raw === null) {
    return [];
  }
  const stored = parseStored(raw);
  if (stored?.userId !== userId) {
    clearRecentSearches(storage);
    return [];
  }
  return stored.results;
}

/** Puts `result` first and returns the list as it now stands. */
export function rememberSearchResult(
  storage: RecentSearchStorage,
  userId: string,
  result: SearchResult,
): readonly SearchResult[] {
  const results = [
    result,
    ...readRecentSearches(storage, userId).filter(
      (item) => item.type !== result.type || item.id !== result.id,
    ),
  ].slice(0, MAX_RECENT);
  attempt(() => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ userId, results }));
  }, undefined);
  return results;
}
