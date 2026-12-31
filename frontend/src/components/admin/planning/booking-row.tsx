'use client';

import type { BookingWithRelations } from 'shared';
import { bookingStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  bookingElementId,
  bookingTimes,
  bookingVehicleLabel,
  mechanicLabel,
} from '@/lib/admin/booking-label';
import { formatDate } from '@/lib/format/date';
import { cn } from '@/lib/utils';
import { startBookingDrag } from './drag';

/** One booking in a list: the agenda, the queue and the overflow. */
export function BookingRow({
  booking,
  onOpen,
  showsDate = false,
  isInQueue = false,
  isAnchor = false,
  isDraggable = false,
}: {
  readonly booking: BookingWithRelations;
  readonly onOpen: (booking: BookingWithRelations) => void;
  /** For a list that is not already divided into days. */
  readonly showsDate?: boolean;
  /** Where nobody has it and it is booked: what is said is what differs. */
  readonly isInQueue?: boolean;
  /** Carries the id a link points at. Once per booking and page. */
  readonly isAnchor?: boolean;
  readonly isDraggable?: boolean;
}) {
  const canDrag = isDraggable && booking.status === 'SCHEDULED';
  return (
    <button
      type="button"
      {...(isAnchor ? { id: bookingElementId(booking.id) } : {})}
      draggable={canDrag}
      onDragStart={(event) => {
        startBookingDrag(event, booking.id);
      }}
      onClick={() => {
        onOpen(booking);
      }}
      className={cn(
        'flex min-h-14 w-full scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-1 rounded-sharp border border-border bg-card px-3 py-2 text-left hover:bg-accent',
        canDrag && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <span className="shrink-0 text-sm font-medium tabular-nums">
        {showsDate ? (
          <span className="block text-xs text-muted-foreground">
            {formatDate(booking.startsAt)}
          </span>
        ) : null}
        {bookingTimes(booking)}
      </span>
      <span className="min-w-40 flex-1">
        <span className="block text-sm font-medium break-words">
          {bookingVehicleLabel(booking)}
        </span>
        <span className="block text-xs break-words text-muted-foreground">
          {booking.customer.name}
          {isInQueue ? null : ` · ${mechanicLabel(booking)}`}
        </span>
      </span>
      {isInQueue && booking.status === 'SCHEDULED' ? null : (
        <StatusBadge status={bookingStatus(booking.status)} />
      )}
    </button>
  );
}
