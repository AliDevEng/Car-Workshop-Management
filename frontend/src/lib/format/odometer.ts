import { kmToMil } from 'shared';

const mileageFormatter = new Intl.NumberFormat('sv-SE', {
  // No forced decimal: a reading is a round number of mil far more often than
  // not, and "13 700,0" is a trailing zero on every odometer in the system.
  // The decimal is still shown when there is one — one tenth of a mil is one
  // kilometre, which is the resolution the column stores.
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/**
 * Odometer readings are stored in km and displayed in mil — the only
 * conversion happens in `shared/units.ts` (CLAUDE.md, PROJECT_SPEC.md §3.5).
 * This only applies Swedish number formatting to that already-converted
 * value.
 */
export function formatOdometer(km: number): string {
  const mil = Number(kmToMil(km));
  return `${mileageFormatter.format(mil)} mil`;
}
