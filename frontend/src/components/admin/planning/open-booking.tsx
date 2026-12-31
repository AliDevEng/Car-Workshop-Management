'use client';

import { CalendarSearchIcon } from 'lucide-react';
import { useState } from 'react';
import type { BookingWithRelations } from 'shared';
import { BookingSheet } from '@/components/admin/booking/booking-sheet';
import { FormSheet } from '@/components/admin/form-sheet';
import { DetailSkeleton, EmptyState } from '@/components/admin/states';
import { Button } from '@/components/ui/button';

/**
 * The booking the address names, found in the period on screen. Kept once
 * found: moving it to another week takes it out of the period before the
 * answer has come.
 */
export function OpenBooking({
  bookingId,
  bookings,
  onClose,
  onSaved,
}: {
  readonly bookingId: string;
  /** `undefined` until the calendar has been read. */
  readonly bookings: readonly BookingWithRelations[] | undefined;
  readonly onClose: () => void;
  readonly onSaved: (booking: BookingWithRelations) => void;
}) {
  const [found, setFound] = useState<BookingWithRelations | null>(null);
  const match = bookings?.find((booking) => booking.id === bookingId);
  if (match !== undefined && found?.id !== bookingId) {
    setFound(match);
  }
  const booking = found?.id === bookingId ? found : match;

  if (booking !== undefined) {
    return (
      <BookingSheet
        key={booking.id}
        booking={booking}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }
  return (
    <FormSheet
      title="Bokning"
      description={
        bookings === undefined
          ? 'Hämtar bokningen.'
          : 'Bokningen kunde inte öppnas.'
      }
      isDirty={false}
      onClose={onClose}
      footer={(requestClose) => (
        <Button
          size="lg"
          type="button"
          variant="secondary"
          onClick={requestClose}
        >
          Stäng
        </Button>
      )}
    >
      {bookings === undefined ? (
        <DetailSkeleton />
      ) : (
        <EmptyState
          icon={CalendarSearchIcon}
          message="Bokningen finns inte i den valda perioden. Den kan ha flyttats till en annan dag."
        />
      )}
    </FormSheet>
  );
}
