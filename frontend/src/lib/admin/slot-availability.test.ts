import { describe, expect, it } from 'vitest';
import type { BookingStatus, BookingWithRelations } from 'shared';
import { nextFreeStart, slotAvailability } from './slot-availability';

const DATE = '2026-10-20';
const at = (time: string) => new Date(`${DATE}T${time}:00.000Z`);

function booking(
  id: string,
  start: string,
  end: string,
  assignedUserId: string | null = 'm1',
  status: BookingStatus = 'SCHEDULED',
): BookingWithRelations {
  const startsAt = at(start).toISOString();
  return {
    id,
    bookingRequestId: null,
    customerId: 'c1',
    vehicleId: null,
    startsAt,
    endsAt: at(end).toISOString(),
    assignedUserId,
    status,
    note: null,
    createdAt: startsAt,
    updatedAt: startsAt,
    customer: { id: 'c1', type: 'PRIVATE', name: 'Kund', phone: '070-1' },
    vehicle: null,
    assignedUser: null,
  };
}

const slot = (
  start: string,
  end: string,
  mechanicId: string | null = 'm1',
) => ({
  date: DATE,
  startsAt: at(start),
  endsAt: at(end),
  mechanicId,
});
const ids = (list: readonly BookingWithRelations[]) => list.map((b) => b.id);

describe('slotAvailability', () => {
  it('treats adjacent bookings as free', () => {
    const result = slotAvailability(
      [booking('before', '08:00', '09:00'), booking('after', '10:00', '11:00')],
      slot('09:00', '10:00'),
    );
    expect(ids(result.sameDay)).toEqual(['before', 'after']);
    expect(result.overlapping).toEqual([]);
  });

  it('counts only what the exclusion constraint counts', () => {
    const result = slotAvailability(
      [
        booking('cancelled', '09:00', '10:00', 'm1', 'CANCELLED'),
        booking('missed', '09:00', '10:00', 'm1', 'NO_SHOW'),
        booking('done', '09:00', '10:00', 'm1', 'DONE'),
        booking('colleague', '09:00', '10:00', 'm2'),
        booking('nobody', '09:00', '10:00', null),
      ],
      slot('09:00', '10:00'),
    );
    expect(ids(result.overlapping)).toEqual(['done']);
  });

  it('looks at everyone when no mechanic is chosen', () => {
    const result = slotAvailability(
      [booking('a', '09:00', '10:00'), booking('b', '09:00', '10:00', null)],
      slot('09:30', '10:30', null),
    );
    expect(ids(result.overlapping)).toEqual(['a', 'b']);
  });

  it('does not let a booking collide with itself', () => {
    const result = slotAvailability([booking('me', '09:00', '10:00')], {
      ...slot('09:30', '10:30'),
      ignoreBookingId: 'me',
    });
    expect(result).toEqual({ sameDay: [], overlapping: [] });
  });

  it('leaves out the next day, which the API includes', () => {
    const tomorrow = {
      ...booking('tomorrow', '08:00', '09:00'),
      startsAt: '2026-10-21T08:00:00.000Z',
      endsAt: '2026-10-21T09:00:00.000Z',
    };
    expect(
      slotAvailability([tomorrow], slot('08:00', '09:00')).sameDay,
    ).toEqual([]);
  });
});

describe('nextFreeStart', () => {
  it('steps past bookings until the whole length fits', () => {
    const busy = [
      booking('b', '10:30', '12:00'),
      booking('a', '09:00', '10:00'),
    ];
    // 10:00 is free for half an hour only.
    expect(nextFreeStart(busy, slot('09:30', '10:30'))).toEqual(at('12:00'));
    expect(nextFreeStart(busy, slot('09:30', '10:00'))).toEqual(at('10:00'));
  });

  it('gives up at the end of the day', () => {
    // 22:00Z is midnight in Stockholm.
    const busy = [booking('a', '09:00', '22:00')];
    expect(nextFreeStart(busy, slot('09:00', '10:00'))).toBeNull();
  });
});
