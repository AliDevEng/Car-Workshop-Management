/**
 * Which versions of a record this browser has made itself.
 *
 * Writes to one order wait for each other, so a header edit asked for at
 * version 3 can be sent when the user's own earlier edit has made it 4. It has
 * to carry 4, or the user is told that somebody else changed the order. But an
 * answer can also bring a colleague's change along, and then the edit must be
 * refused: it was made without having seen it. The version therefore only
 * follows steps of exactly one.
 */
export interface OwnWrites {
  readonly record: (id: string, before: number, after: number) => void;
  readonly follow: (id: string, asked: number) => number;
}

export function createOwnWrites(): OwnWrites {
  const versions = new Map<string, Set<number>>();
  return {
    record: (id, before, after) => {
      if (after === before + 1) {
        versions.set(id, (versions.get(id) ?? new Set()).add(after));
      }
    },
    follow: (id, asked) => {
      const own = versions.get(id);
      let version = asked;
      while (own?.has(version + 1) === true) {
        version += 1;
      }
      return version;
    },
  };
}
