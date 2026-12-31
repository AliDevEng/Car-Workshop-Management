import {
  BOOKING_STATUSES_NOT_OCCUPYING_A_SLOT,
  stockholmDate,
  stockholmDayEnd,
  stockholmDayStart,
  type BookingWithRelations,
} from 'shared';

/**
 * What the calendar says about a proposed time (F13.6.4).
 *
 * **Advice, not a check.** The guarantee is the exclusion constraint the insert
 * runs into (§6.2). This is what lets the staff member see a collision while
 * the customer is still on the telephone.
 */

export interface ProposedSlot {
  readonly date: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** `null` for an unassigned booking, which occupies nobody's calendar. */
  readonly mechanicId: string | null;
  /** The booking being moved, which does not collide with itself. */
  readonly ignoreBookingId?: string | undefined;
}

export interface SlotAvailability {
  /** What occupies the day, for the chosen mechanic or for everyone. */
  readonly sameDay: readonly BookingWithRelations[];
  readonly overlapping: readonly BookingWithRelations[];
}

interface Interval {
  readonly start: number;
  readonly end: number;
}

function intervalOf(booking: BookingWithRelations): Interval {
  return {
    start: new Date(booking.startsAt).getTime(),
    end: new Date(booking.endsAt).getTime(),
  };
}

/** Half-open: a job ending at 10:00 and one starting at 10:00 are adjacent. */
function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

export function slotAvailability(
  bookings: readonly BookingWithRelations[],
  slot: ProposedSlot,
): SlotAvailability {
  const day = {
    start: stockholmDayStart(slot.date).getTime(),
    end: stockholmDayEnd(slot.date).getTime(),
  };
  const proposed = {
    start: slot.startsAt.getTime(),
    end: slot.endsAt.getTime(),
  };
  const sameDay = bookings.filter(
    (booking) =>
      !BOOKING_STATUSES_NOT_OCCUPYING_A_SLOT.includes(booking.status) &&
      booking.id !== slot.ignoreBookingId &&
      (slot.mechanicId === null ||
        booking.assignedUserId === slot.mechanicId) &&
      overlaps(intervalOf(booking), day),
  );
  return {
    sameDay,
    overlapping: sameDay.filter((booking) =>
      overlaps(intervalOf(booking), proposed),
    ),
  };
}

/**
 * The first time from the proposed one on that is long enough and free, or
 * `null` when it would start on another day.
 */
export function nextFreeStart(
  sameDay: readonly BookingWithRelations[],
  slot: ProposedSlot,
): Date | null {
  const length = slot.endsAt.getTime() - slot.startsAt.getTime();
  const busy = sameDay.map(intervalOf).sort((a, b) => a.start - b.start);
  let start = slot.startsAt.getTime();
  for (const interval of busy) {
    if (overlaps(interval, { start, end: start + length })) {
      start = interval.end;
    }
  }
  const found = new Date(start);
  return stockholmDate(found) === slot.date ? found : null;
}
