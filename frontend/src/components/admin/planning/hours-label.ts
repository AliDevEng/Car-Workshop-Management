import type { HoursOnDate } from 'shared';

/** `null` while the opening hours are not known. */
export function hoursLabel(hours: HoursOnDate | null): string | null {
  if (hours === null) {
    return null;
  }
  const times =
    hours.opensAt === null || hours.closesAt === null
      ? 'Stängt'
      : `${hours.opensAt}–${hours.closesAt}`;
  return hours.name === null ? times : `${times} · ${hours.name}`;
}
