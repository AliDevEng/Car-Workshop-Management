/**
 * Staff names, shortened for the screen.
 *
 * The backend has its own `formatFirstName` for the customer's copy of a
 * document (`backend/src/pdf/format.ts`) — that one is a print rule and lives
 * with the other PDF formatters. These two are the admin UI's, where the
 * question is how much of a colleague's name fits in a table cell.
 *
 * Both split on whitespace rather than cleverly: `Anna-Lena Ek` keeps its
 * hyphen, and a single-word name is returned whole.
 */

function nameParts(name: string): readonly string[] {
  return name.trim().split(/\s+/).filter(Boolean);
}

/** `Mohammad Rezai` → `Mohammad`. For a greeting. */
export function formatFirstName(name: string): string {
  const [first] = nameParts(name);
  return first ?? '';
}

/**
 * `Mohammad Rezai` → `Mohammad R.`
 *
 * The work-order list names the mechanic in a column that competes with the
 * amount for width, and inside the workshop a first name and an initial
 * identifies a colleague (owner's decision, 2026-12-21). The full name is
 * still on the work order itself.
 *
 * A middle name is dropped: the initial is taken from the *last* part, which
 * is the family name, so `Åsa Maria Öberg` → `Åsa Ö.`
 */
export function formatShortName(name: string): string {
  const parts = nameParts(name);
  const [first] = parts;
  if (first === undefined) {
    return '';
  }
  const last = parts.length > 1 ? parts.at(-1) : undefined;
  if (last === undefined) {
    return first;
  }
  return `${first} ${last.slice(0, 1).toUpperCase()}.`;
}
