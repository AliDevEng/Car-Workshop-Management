'use client';

import {
  CircleCheckIcon,
  CircleHelpIcon,
  InfoIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  hoursOnDate,
  stockholmWallClock,
  type BookingWithRelations,
  type HoursOnDate,
} from 'shared';
import { Button } from '@/components/ui/button';
import {
  bookingTimes,
  bookingVehicleLabel,
  mechanicLabel,
} from '@/lib/admin/booking-label';
import {
  slotInstants,
  type SlotDraft,
  type SlotInstants,
} from '@/lib/admin/booking-slot';
import { calendarRangeForDay } from '@/lib/admin/calendar';
import { nextFreeStart, slotAvailability } from '@/lib/admin/slot-availability';
import { useIsOnline } from '@/lib/admin/use-is-online';
import { useCalendar } from '@/lib/api/bookings';
import { useSettings } from '@/lib/api/settings';
import { useUserRoster } from '@/lib/api/users';
import { formatTime } from '@/lib/format/date';
import { cn } from '@/lib/utils';

const TONES = {
  free: { icon: CircleCheckIcon, className: 'text-status-moss' },
  busy: { icon: TriangleAlertIcon, className: 'text-status-oxide' },
  unknown: { icon: CircleHelpIcon, className: 'text-status-oxide' },
  neutral: { icon: InfoIcon, className: 'text-muted-foreground' },
} as const satisfies Record<string, { icon: LucideIcon; className: string }>;

function Line({
  tone,
  children,
}: {
  readonly tone: keyof typeof TONES;
  readonly children: ReactNode;
}) {
  const { icon: Icon, className } = TONES[tone];
  return (
    <p className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-4 shrink-0', className)}
      />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** What to say about the opening hours, or `null` when the time is within. */
function openingHoursNote(
  hours: HoursOnDate,
  { startsAt, endsAt }: SlotInstants,
): string | null {
  if (hours.opensAt === null || hours.closesAt === null) {
    return hours.name === null
      ? 'Verkstaden har stängt den här dagen.'
      : `Verkstaden har stängt den här dagen (${hours.name}).`;
  }
  const start = stockholmWallClock(startsAt);
  const end = stockholmWallClock(endsAt);
  const isWithin =
    start.slice(11) >= hours.opensAt &&
    end.slice(11) <= hours.closesAt &&
    start.slice(0, 10) === end.slice(0, 10);
  return isWithin
    ? null
    : `Utanför öppettiderna, som är ${hours.opensAt}–${hours.closesAt}.`;
}

function DayList({
  bookings,
  overlapping,
}: {
  readonly bookings: readonly BookingWithRelations[];
  readonly overlapping: readonly BookingWithRelations[];
}) {
  return (
    <ul className="flex flex-col gap-1.5 border-t border-border pt-2 text-sm">
      {bookings.map((booking) => (
        <li key={booking.id} className="flex gap-3">
          <span className="shrink-0 font-medium tabular-nums">
            {bookingTimes(booking)}
          </span>
          <span className="min-w-0">
            {bookingVehicleLabel(booking)}, {booking.customer.name}
            <span className="text-muted-foreground">
              {' · '}
              {mechanicLabel(booking)}
              {overlapping.includes(booking) ? ' · samma tid' : ''}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * What the calendar says about the chosen time, in a sentence (F13.6.4).
 *
 * "Ledig" is said about one mechanic, from the last answer the server gave.
 * Without a mechanic there is nobody to be free, and without an answer the
 * panel says that it does not know.
 */
export function SlotSummary({
  slot,
  ignoreBookingId,
  onPickStart,
}: {
  readonly slot: SlotDraft;
  readonly ignoreBookingId?: string;
  readonly onPickStart: (startTime: string) => void;
}) {
  const [showsDay, setShowsDay] = useState(false);
  const { date } = slot;
  const dayQuery = useCalendar(
    date === null ? { from: '', to: '' } : calendarRangeForDay(date),
    // A form can stay open for a whole telephone call.
    { enabled: date !== null, refetchInterval: 60_000 },
  );
  const isOnline = useIsOnline();
  const settingsQuery = useSettings();
  const rosterQuery = useUserRoster();
  const instants = slotInstants(slot);
  if (date === null || instants === null) {
    return null;
  }

  const hoursNote =
    settingsQuery.data === undefined
      ? null
      : openingHoursNote(hoursOnDate(settingsQuery.data, date), instants);

  function availability(): ReactNode {
    // An older answer is no answer: somebody may have booked since. Offline
    // there is no newer one to be had.
    if (dayQuery.isError || !isOnline) {
      return (
        <>
          <Line tone="unknown">
            Kalendern kunde inte läsas, så vi vet inte om tiden är ledig.
          </Line>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="self-start"
            isPending={dayQuery.isFetching}
            onClick={() => {
              void dayQuery.refetch();
            }}
          >
            Försök igen
          </Button>
        </>
      );
    }
    if (dayQuery.data === undefined || date === null || instants === null) {
      return <Line tone="neutral">Läser kalendern…</Line>;
    }

    const proposed = {
      date,
      ...instants,
      mechanicId: slot.assignedUserId,
      ignoreBookingId,
    };
    const { sameDay, overlapping } = slotAvailability(
      dayQuery.data.data,
      proposed,
    );
    const mechanic =
      rosterQuery.data?.data.find((user) => user.id === slot.assignedUserId)
        ?.name ??
      overlapping[0]?.assignedUser?.name ??
      'Mekanikern';
    const times = `${formatTime(instants.startsAt)}–${formatTime(instants.endsAt)}`;
    const nextFree =
      slot.assignedUserId !== null && overlapping.length > 0
        ? nextFreeStart(sameDay, proposed)
        : null;
    const [first, ...rest] = overlapping;

    return (
      <>
        {slot.assignedUserId === null ? (
          <Line tone="neutral">
            Ingen mekaniker är vald, så tiden reserveras inte hos någon.
            {overlapping.length === 0
              ? ''
              : ` ${String(overlapping.length)} ${overlapping.length === 1 ? 'annan bokning' : 'andra bokningar'} ligger på samma tid.`}
          </Line>
        ) : first === undefined ? (
          <Line tone="free">
            {mechanic} är ledig {times} enligt kalendern.
          </Line>
        ) : (
          <Line tone="busy">
            {mechanic} är upptagen {bookingTimes(first)} med{' '}
            {bookingVehicleLabel(first)}, {first.customer.name}
            {rest.length === 0 ? '' : ` och ${String(rest.length)} till`}.
          </Line>
        )}
        {nextFree === null ? null : (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="self-start"
            onClick={() => {
              onPickStart(formatTime(nextFree));
            }}
          >
            Byt till nästa lediga tid, {formatTime(nextFree)}
          </Button>
        )}
        {sameDay.length === 0 ? null : (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="-ml-3 self-start"
            aria-expanded={showsDay}
            onClick={() => {
              setShowsDay(!showsDay);
            }}
          >
            {showsDay
              ? 'Dölj dagens bokningar'
              : `Visa dagens bokningar (${String(sameDay.length)})`}
          </Button>
        )}
        {showsDay && sameDay.length > 0 ? (
          <DayList bookings={sameDay} overlapping={overlapping} />
        ) : null}
      </>
    );
  }

  return (
    <div
      role="group"
      aria-label="Tillgänglighet"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-sharp border border-border bg-muted/40 p-3"
    >
      {hoursNote === null ? null : <Line tone="neutral">{hoursNote}</Line>}
      {availability()}
    </div>
  );
}
