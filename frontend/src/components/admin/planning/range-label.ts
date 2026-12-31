import { formatInTimeZone } from 'date-fns-tz';
import { sv } from 'date-fns/locale';
import { WORKSHOP_TIMEZONE } from 'shared';
import { capitalise } from '@/lib/format/date';

function format(day: string, pattern: string): string {
  return formatInTimeZone(`${day}T12:00:00.000Z`, WORKSHOP_TIMEZONE, pattern, {
    locale: sv,
  });
}

/** `Måndag 4 januari 2027`, `4–10 januari 2027` or `28 december 2026–3 januari 2027`. */
export function rangeLabel(days: readonly string[]): string {
  const first = days[0];
  const last = days.at(-1);
  if (first === undefined || last === undefined) {
    return '';
  }
  if (first === last) {
    return capitalise(format(first, 'EEEE d MMMM yyyy'));
  }
  const startPattern =
    first.slice(0, 7) === last.slice(0, 7)
      ? 'd'
      : first.slice(0, 4) === last.slice(0, 4)
        ? 'd MMMM'
        : 'd MMMM yyyy';
  return `${format(first, startPattern)}–${format(last, 'd MMMM yyyy')}`;
}
