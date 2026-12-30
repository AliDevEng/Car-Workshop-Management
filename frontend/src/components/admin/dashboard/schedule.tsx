'use client';

import { CalendarDaysIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { BookingWithRelations, Dashboard } from 'shared';
import { bookingStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { EmptyState } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  bookingHref,
  bookingsHref,
  type DashboardView,
} from '@/lib/admin/admin-urls';
import { formatTime, formatWeekdayDate } from '@/lib/format/date';
import { Panel, PanelRow, RowSkeleton } from './panel';

/** A full day would push everything below it out of reach on a phone. */
const COLLAPSED_ROWS = 8;

export function bookingVehicleLabel(booking: BookingWithRelations): string {
  return booking.vehicle === null
    ? 'Fordon saknas'
    : `${booking.vehicle.registrationNumberDisplay} · ${booking.vehicle.make} ${booking.vehicle.model}`;
}

function ScheduleRows({
  bookings,
  date,
}: {
  readonly bookings: readonly BookingWithRelations[];
  readonly date: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? bookings : bookings.slice(0, COLLAPSED_ROWS);

  return (
    <div className="flex flex-col gap-2">
      {shown.map((booking) => (
        <PanelRow
          key={booking.id}
          href={bookingHref(booking, date)}
          className="min-h-16 grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[88px_minmax(0,1fr)_auto]"
        >
          <span className="text-sm font-medium tabular-nums">
            {formatTime(booking.startsAt)}-{formatTime(booking.endsAt)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {bookingVehicleLabel(booking)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {booking.customer.name} ·{' '}
              {booking.assignedUser === null
                ? 'Ej tilldelad'
                : booking.assignedUser.name}
            </span>
          </span>
          {/* Under the text on a phone, where beside it leaves no room for
              the registration number. */}
          <StatusBadge
            status={bookingStatus(booking.status)}
            className="max-sm:col-start-2 max-sm:justify-self-start"
          />
        </PanelRow>
      ))}
      {bookings.length > COLLAPSED_ROWS ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          aria-expanded={expanded}
          className="self-start"
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {expanded
            ? 'Visa färre'
            : `Visa alla ${String(bookings.length)} bokningar`}
        </Button>
      ) : null}
    </div>
  );
}

/** The selected day. In `Mina arbeten` it is the mechanic's own bookings. */
export function DashboardSchedule({
  data,
  view,
  userId,
}: {
  readonly data: Dashboard | undefined;
  readonly view: DashboardView;
  readonly userId: string;
}) {
  const isMine = view === 'mina';
  const bookings = data?.todaysBookings.filter(
    (booking) => !isMine || booking.assignedUserId === userId,
  );

  return (
    <Panel
      title={isMine ? 'Mina bokningar' : 'Dagens planering'}
      {...(data === undefined
        ? {}
        : { description: `Gäller ${formatWeekdayDate(data.date)}.` })}
      icon={CalendarDaysIcon}
      accent="blue"
      action={
        bookings === undefined ? null : (
          <Badge tone="neutral" className="tabular-nums">
            {bookings.length} {bookings.length === 1 ? 'bokning' : 'bokningar'}
          </Badge>
        )
      }
    >
      {data === undefined || bookings === undefined ? (
        <RowSkeleton rows={4} />
      ) : bookings.length === 0 ? (
        <EmptyState
          inline
          icon={CalendarDaysIcon}
          /*
           * Only what the data proves (R02): an empty schedule says nothing
           * about the inbox or the cars already in the workshop.
           */
          message={
            isMine
              ? 'Du har inga bokningar den här dagen.'
              : 'Inga bokningar den här dagen.'
          }
          action={
            <Button asChild variant="secondary" size="lg">
              <Link href={bookingsHref({ vy: 'dag', date: data.date })}>
                Öppna planeringen
              </Link>
            </Button>
          }
          className="py-1"
        />
      ) : (
        // Keyed on the day, so a new one starts collapsed.
        <ScheduleRows key={data.date} bookings={bookings} date={data.date} />
      )}
    </Panel>
  );
}
