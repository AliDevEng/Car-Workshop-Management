'use client';

import { CircleCheckIcon } from 'lucide-react';
import { useState } from 'react';
import type { BookingWithRelations } from 'shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BookingRow } from './booking-row';

const COLLAPSED_ROWS = 3;

/**
 * `Ej tilldelade` for the period (F13.5.2): work nobody has been given, kept
 * out of the mechanics' columns so that it is neither counted twice nor drawn
 * as if somebody had it.
 */
export function UnassignedQueue({
  bookings,
  closed,
  showsDate,
  isBesideGrid,
  onOpen,
}: {
  readonly bookings: readonly BookingWithRelations[];
  /** Cancelled, missed or finished without a mechanic. Listed, not counted. */
  readonly closed: readonly BookingWithRelations[];
  readonly showsDate: boolean;
  /** A narrow column of its own where the screen is wide enough. */
  readonly isBesideGrid: boolean;
  readonly onOpen: (booking: BookingWithRelations) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const [showsClosed, setShowsClosed] = useState(false);
  const shown = showsAll ? bookings : bookings.slice(0, COLLAPSED_ROWS);

  function rows(list: readonly BookingWithRelations[]) {
    return (
      <ul
        className={cn(
          'grid gap-2 md:grid-cols-3',
          isBesideGrid && 'xl:grid-cols-1',
        )}
      >
        {list.map((booking) => (
          <li key={booking.id}>
            <BookingRow
              booking={booking}
              onOpen={onOpen}
              showsDate={showsDate}
              isInQueue
              isAnchor
              isDraggable
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="unassigned-heading"
      className="flex min-w-0 flex-col gap-2 rounded-soft border border-border bg-card/45 p-3"
    >
      <div className="flex min-h-11 items-center gap-2">
        <h3
          id="unassigned-heading"
          className="font-heading text-base font-medium"
        >
          Ej tilldelade
        </h3>
        <Badge
          tone={bookings.length === 0 ? 'neutral' : 'hivis'}
          className="tabular-nums"
        >
          {bookings.length}
        </Badge>
        {bookings.length > COLLAPSED_ROWS ? (
          <Button
            size="lg"
            type="button"
            variant="ghost"
            className="ml-auto"
            aria-expanded={showsAll}
            onClick={() => {
              setShowsAll(!showsAll);
            }}
          >
            {showsAll ? 'Visa färre' : `Visa alla ${String(bookings.length)}`}
          </Button>
        ) : null}
      </div>

      {bookings.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleCheckIcon aria-hidden="true" className="size-4 shrink-0" />
          Inget väntar på en mekaniker i perioden.
        </p>
      ) : (
        rows(shown)
      )}

      {closed.length === 0 ? null : (
        <>
          <Button
            size="lg"
            type="button"
            variant="ghost"
            className="self-start"
            aria-expanded={showsClosed}
            onClick={() => {
              setShowsClosed(!showsClosed);
            }}
          >
            {showsClosed
              ? 'Dölj avslutade utan mekaniker'
              : `Visa avslutade utan mekaniker (${String(closed.length)})`}
          </Button>
          {showsClosed ? rows(closed) : null}
        </>
      )}
    </section>
  );
}
