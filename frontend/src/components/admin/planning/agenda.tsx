'use client';

import type { BookingWithRelations, HoursOnDate } from 'shared';
import { Badge } from '@/components/ui/badge';
import { capitalise, formatWeekdayDate } from '@/lib/format/date';
import { BookingRow } from './booking-row';
import { hoursLabel } from './hours-label';

/**
 * The period as a list, day by day (F13.5.4). A day without bookings keeps its
 * heading: "nothing on Thursday" is an answer, a missing Thursday is not.
 */
export function Agenda({
  days,
  today,
  byDay,
  hoursOn,
  onOpen,
}: {
  readonly days: readonly string[];
  readonly today: string;
  readonly byDay: ReadonlyMap<string, readonly BookingWithRelations[]>;
  readonly hoursOn: (day: string) => HoursOnDate | null;
  readonly onOpen: (booking: BookingWithRelations) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {days.map((day) => {
        const bookings = byDay.get(day) ?? [];
        const hours = hoursLabel(hoursOn(day));
        return (
          <section
            key={day}
            aria-labelledby={`agenda-${day}`}
            className="flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3
                id={`agenda-${day}`}
                className="font-heading text-base font-medium"
                aria-current={day === today ? 'date' : undefined}
              >
                {capitalise(formatWeekdayDate(day))}
              </h3>
              {day === today ? <Badge tone="signal">Idag</Badge> : null}
              {hours === null ? null : (
                <span className="text-xs text-muted-foreground">{hours}</span>
              )}
            </div>
            {bookings.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Inga tilldelade bokningar.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {bookings.map((booking) => (
                  <li key={booking.id}>
                    <BookingRow booking={booking} onOpen={onOpen} isAnchor />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
