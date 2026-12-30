import type { SearchResult } from 'shared';
import { describe, expect, it } from 'vitest';
import {
  clearRecentSearches,
  readRecentSearches,
  rememberSearchResult,
  type RecentSearchStorage,
} from './recent-searches';

const KEY = 'mrauto.recentSearches';
const ANNA = 'user-anna';
const BJORN = 'user-bjorn';

function memoryStorage(
  initial?: string,
): RecentSearchStorage & { readonly raw: () => string | null } {
  const values = new Map<string, string>();
  if (initial !== undefined) {
    values.set(KEY, initial);
  }
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
    raw: () => values.get(KEY) ?? null,
  };
}

function customer(id: string): SearchResult {
  return {
    type: 'CUSTOMER',
    id,
    name: `Kund ${id}`,
    customerType: 'PRIVATE',
    phone: '070-123 45 67',
  };
}

describe('recent searches', () => {
  it('returns what the same user opened, newest first', () => {
    const storage = memoryStorage();
    rememberSearchResult(storage, ANNA, customer('1'));
    rememberSearchResult(storage, ANNA, customer('2'));

    expect(readRecentSearches(storage, ANNA).map((item) => item.id)).toEqual([
      '2',
      '1',
    ]);
  });

  it('moves an entry to the front instead of repeating it', () => {
    const storage = memoryStorage();
    rememberSearchResult(storage, ANNA, customer('1'));
    rememberSearchResult(storage, ANNA, customer('2'));
    rememberSearchResult(storage, ANNA, customer('1'));

    expect(readRecentSearches(storage, ANNA).map((item) => item.id)).toEqual([
      '1',
      '2',
    ]);
  });

  it('keeps at most six', () => {
    const storage = memoryStorage();
    for (let index = 0; index < 9; index += 1) {
      rememberSearchResult(storage, ANNA, customer(String(index)));
    }

    expect(readRecentSearches(storage, ANNA)).toHaveLength(6);
  });

  it("never shows one user another user's entries, and deletes them", () => {
    const storage = memoryStorage();
    rememberSearchResult(storage, ANNA, customer('1'));

    expect(readRecentSearches(storage, BJORN)).toEqual([]);
    expect(storage.raw()).toBeNull();
  });

  it('does not mix two users when the second one opens something', () => {
    const storage = memoryStorage();
    rememberSearchResult(storage, ANNA, customer('1'));
    rememberSearchResult(storage, BJORN, customer('2'));

    expect(readRecentSearches(storage, BJORN).map((item) => item.id)).toEqual([
      '2',
    ]);
  });

  it('discards entries saved before they belonged to a user', () => {
    const storage = memoryStorage(JSON.stringify([customer('1')]));

    expect(readRecentSearches(storage, ANNA)).toEqual([]);
    expect(storage.raw()).toBeNull();
  });

  it.each(['not json', '{}', 'null', '{"userId":"user-anna","results":[{}]}'])(
    'discards unreadable content: %s',
    (content) => {
      const storage = memoryStorage(content);

      expect(readRecentSearches(storage, ANNA)).toEqual([]);
      expect(storage.raw()).toBeNull();
    },
  );

  it('is empty after clearing', () => {
    const storage = memoryStorage();
    rememberSearchResult(storage, ANNA, customer('1'));
    clearRecentSearches(storage);

    expect(storage.raw()).toBeNull();
    expect(readRecentSearches(storage, ANNA)).toEqual([]);
  });

  it('survives a browser that refuses storage', () => {
    const refuse = (): never => {
      throw new Error('denied');
    };
    const storage: RecentSearchStorage = {
      getItem: refuse,
      setItem: refuse,
      removeItem: refuse,
    };

    expect(readRecentSearches(storage, ANNA)).toEqual([]);
    expect(rememberSearchResult(storage, ANNA, customer('1'))).toHaveLength(1);
    expect(() => {
      clearRecentSearches(storage);
    }).not.toThrow();
  });
});
