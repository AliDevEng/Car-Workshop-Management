import type { BookingWithRelations } from 'shared';
import { formatTime } from '@/lib/format/date';

/** `07:00–08:30`, with the two ends always written the same way. */
export function bookingTimes(
  booking: Pick<BookingWithRelations, 'startsAt' | 'endsAt'>,
): string {
  return `${formatTime(booking.startsAt)}–${formatTime(booking.endsAt)}`;
}

export function bookingVehicleLabel(
  booking: Pick<BookingWithRelations, 'vehicle'>,
): string {
  return booking.vehicle === null
    ? 'Fordon saknas'
    : `${booking.vehicle.registrationNumberDisplay} · ${booking.vehicle.make} ${booking.vehicle.model}`;
}

export function mechanicLabel(
  booking: Pick<BookingWithRelations, 'assignedUser'>,
): string {
  return booking.assignedUser?.name ?? 'Ej tilldelad';
}

/** The id a `#booking-…` link points at. */
export function bookingElementId(bookingId: string): string {
  return `booking-${bookingId}`;
}
