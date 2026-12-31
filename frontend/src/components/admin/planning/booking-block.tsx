'use client';

import type { CSSProperties } from 'react';
import type { BookingWithRelations } from 'shared';
import { STATUS_PRESENTATION, bookingStatus } from '@/components/admin/status';
import { StatusIcon } from '@/components/admin/status-badge';
import {
  bookingElementId,
  bookingTimes,
  bookingVehicleLabel,
  mechanicLabel,
} from '@/lib/admin/booking-label';
import { formatTime } from '@/lib/format/date';
import { cn } from '@/lib/utils';
import { startBookingDrag } from './drag';

const TONE_CLASSES: Readonly<Record<string, string>> = {
  neutral: 'border-border bg-card text-foreground',
  signal: 'border-signal/50 bg-signal/14 text-status-signal',
  hivis: 'border-hivis/55 bg-hivis/18 text-status-hivis',
  oxide: 'border-oxide/50 bg-oxide/14 text-status-oxide',
  moss: 'border-moss/50 bg-moss/14 text-status-moss',
};

/**
 * One booking on the grid. Its caller says where it goes.
 *
 * The full text is always there for a screen reader and in the tooltip; what a
 * narrow or short block cannot show is only hidden from view.
 */
export function BookingBlock({
  booking,
  style,
  isClipped,
  isNarrow,
  isShort,
  showsMechanic,
  onOpen,
}: {
  readonly booking: BookingWithRelations;
  readonly style: CSSProperties;
  /** The real interval reaches outside the visible hours. */
  readonly isClipped: boolean;
  readonly isNarrow: boolean;
  /** A single row high: one line of text. */
  readonly isShort: boolean;
  /** In the week view, where the column does not say whose work it is. */
  readonly showsMechanic: boolean;
  readonly onOpen: (booking: BookingWithRelations) => void;
}) {
  const status = bookingStatus(booking.status);
  const { tone } = STATUS_PRESENTATION[status.meaning];
  const isDraggable = booking.status === 'SCHEDULED';

  return (
    <button
      id={bookingElementId(booking.id)}
      type="button"
      draggable={isDraggable}
      title={`${bookingTimes(booking)}, ${bookingVehicleLabel(booking)}, ${booking.customer.name}, ${mechanicLabel(booking)}, ${status.label}`}
      onDragStart={(event) => {
        startBookingDrag(event, booking.id);
      }}
      onClick={() => {
        onOpen(booking);
      }}
      style={style}
      className={cn(
        'z-10 m-px flex min-w-0 scroll-mt-24 overflow-hidden rounded-sharp border px-1 py-0.5 text-left text-xs leading-tight',
        isShort ? 'items-center gap-1.5' : 'flex-col',
        'focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1',
        isDraggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        TONE_CLASSES[tone],
      )}
    >
      <span className="flex max-w-full shrink-0 items-center gap-1 font-medium tabular-nums">
        {isNarrow && isShort ? null : (
          <StatusIcon status={status} className="size-3 shrink-0" />
        )}
        {isNarrow || isShort ? (
          <>
            <span aria-hidden="true">{formatTime(booking.startsAt)}</span>
            <span className="sr-only">{bookingTimes(booking)}</span>
          </>
        ) : (
          <span className="truncate">{bookingTimes(booking)}</span>
        )}
        {isClipped ? <span aria-hidden="true">⋯</span> : null}
      </span>
      <span className="max-w-full shrink-0 truncate font-medium">
        {booking.vehicle?.registrationNumberDisplay ?? 'Fordon saknas'}
      </span>
      <span className="max-w-full truncate">{booking.customer.name}</span>
      {showsMechanic ? (
        <span className="max-w-full truncate opacity-80">
          {mechanicLabel(booking)}
        </span>
      ) : null}
      <span className="sr-only">{status.label}</span>
    </button>
  );
}
