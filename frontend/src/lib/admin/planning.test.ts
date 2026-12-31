import { describe, expect, it } from 'vitest';
import type { BookingStatus, BookingWithRelations } from 'shared';
import {
  calendarBoundsFor,
  isOpenAt,
  layoutOverlaps,
  planBookings,
  planningDay,
  type Span,
} from './planning';

const WEEK = [
  '2026-10-19',
  '2026-10-20',
  '2026-10-21',
  '2026-10-22',
  '2026-10-23',
  '2026-10-24',
  '2026-10-25',
];

function booking(
  id: string,
  startsAt: string,
  endsAt: string,
  assignedUserId: string | null,
  status: BookingStatus = 'SCHEDULED',
): BookingWithRelations {
  return {
    id,
    bookingRequestId: null,
    customerId: 'c1',
    vehicleId: null,
    startsAt,
    endsAt,
    assignedUserId,
    status,
    note: null,
    createdAt: startsAt,
    updatedAt: startsAt,
    customer: { id: 'c1', type: 'PRIVATE', name: 'Kund', phone: '070-1' },
    vehicle: null,
    assignedUser:
      assignedUserId === null
        ? null
        : { id: assignedUserId, name: 'Mek', role: 'MECHANIC' },
  };
}

describe('planningDay', () => {
  it('reads the day in Stockholm', () => {
    // 22:30Z on the 19th is 00:30 on the 20th.
    expect(
      planningDay(
        {
          startsAt: '2026-10-19T22:30:00.000Z',
          endsAt: '2026-10-19T23:30:00.000Z',
        },
        WEEK,
      ),
    ).toBe('2026-10-20');
  });

  it('puts work that began earlier on the first day it is seen', () => {
    expect(
      planningDay(
        {
          startsAt: '2026-10-18T10:00:00.000Z',
          endsAt: '2026-10-19T10:00:00.000Z',
        },
        WEEK,
      ),
    ).toBe('2026-10-19');
  });

  it('leaves out work that ended at the midnight the period begins', () => {
    expect(
      planningDay(
        {
          startsAt: '2026-10-18T18:00:00.000Z',
          endsAt: '2026-10-18T22:00:00.000Z',
        },
        WEEK,
      ),
    ).toBeNull();
  });

  it('leaves out the day after, which the API includes', () => {
    expect(
      planningDay(
        {
          startsAt: '2026-10-26T09:00:00.000Z',
          endsAt: '2026-10-26T10:00:00.000Z',
        },
        WEEK,
      ),
    ).toBeNull();
  });
});

describe('planBookings', () => {
  const at = (hour: string) => `2026-10-20T${hour}:00.000Z`;
  const bookings = [
    booking('a', at('08:00'), at('09:00'), 'm1'),
    booking('b', at('08:00'), at('09:00'), 'm2'),
    booking('c', at('08:00'), at('09:00'), null),
    booking('d', at('09:00'), at('10:00'), null, 'CANCELLED'),
    booking('e', at('09:00'), at('10:00'), null, 'IN_PROGRESS'),
    booking('f', at('09:00'), at('10:00'), 'm1', 'CANCELLED'),
  ];
  const ids = (list: readonly BookingWithRelations[] | undefined) =>
    list?.map((entry) => entry.id);

  it('puts every booking in exactly one place', () => {
    const plan = planBookings(bookings, WEEK, null);
    const all = [
      ...[...plan.byDay.values()].flat(),
      ...plan.unassigned,
      ...plan.closedUnassigned,
    ];
    expect(ids(all)?.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(plan.assignedCount).toBe(3);
  });

  it('queues only work that is left to do', () => {
    const plan = planBookings(bookings, WEEK, null);
    expect(ids(plan.unassigned)).toEqual(['c', 'e']);
    expect(ids(plan.closedUnassigned)).toEqual(['d']);
  });

  it('narrows the days to one mechanic, never the queue', () => {
    const plan = planBookings(bookings, WEEK, 'm2');
    expect(ids(plan.byDay.get('2026-10-20'))).toEqual(['b']);
    expect(plan.assignedCount).toBe(1);
    expect(ids(plan.unassigned)).toEqual(['c', 'e']);
  });
});

describe('layoutOverlaps', () => {
  const span = (item: string, start: number, end: number): Span<string> => ({
    item,
    start,
    end,
  });

  it('gives work that does not overlap the whole width', () => {
    const { placed, overflow } = layoutOverlaps(
      [span('a', 1, 3), span('b', 3, 5)],
      2,
    );
    expect(placed.map((p) => [p.item, p.lane, p.laneCount])).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
    ]);
    expect(overflow).toEqual([]);
  });

  it('shares the width only where there is an overlap', () => {
    const { placed } = layoutOverlaps(
      [span('a', 1, 4), span('b', 2, 3), span('c', 8, 9)],
      3,
    );
    expect(placed.map((p) => [p.item, p.lane, p.laneCount])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 1],
    ]);
  });

  it.each([6, 7, 8, 9, 10])(
    'loses none of %i simultaneous bookings',
    (count) => {
      const items = Array.from({ length: count }, (_, i) => `b${String(i)}`);
      const { placed, overflow } = layoutOverlaps(
        items.map((item) => span(item, 1, 3)),
        3,
      );
      expect(placed).toHaveLength(2);
      expect(overflow).toHaveLength(1);
      expect(overflow[0]?.hidden).toHaveLength(count - 2);
      expect(overflow[0]?.all).toEqual(items);
      expect(overflow[0]?.lane).toBe(2);
      expect(
        [...placed.map((p) => p.item), ...(overflow[0]?.hidden ?? [])].sort(),
      ).toEqual([...items].sort());
    },
  );

  it('gathers everything when only one lane is readable', () => {
    const { placed, overflow } = layoutOverlaps(
      [span('a', 1, 3), span('b', 2, 4)],
      1,
    );
    expect(placed).toEqual([]);
    expect(overflow[0]).toMatchObject({ start: 1, end: 4, hidden: ['a', 'b'] });
  });

  it('keeps separate crowded intervals apart', () => {
    const { overflow } = layoutOverlaps(
      [
        span('long', 1, 10),
        span('a', 1, 3),
        span('b', 1, 3),
        span('c', 7, 9),
        span('d', 7, 9),
      ],
      2,
    );
    expect(overflow.map((o) => o.hidden)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(overflow[0]?.all).toEqual(['long', 'a', 'b']);
  });
});

describe('calendarBoundsFor', () => {
  const open = { opensAt: '12:00', closesAt: '20:00', name: null };

  it('reaches the closing time', () => {
    expect(calendarBoundsFor([], [open])).toMatchObject({
      startHour: 7,
      endHour: 20,
    });
  });

  it('ignores closed days', () => {
    expect(
      calendarBoundsFor([], [{ opensAt: null, closesAt: null, name: null }]),
    ).toMatchObject({ startHour: 7, endHour: 19 });
  });

  it('reaches an early and a late booking, in local time', () => {
    expect(
      calendarBoundsFor(
        [
          {
            startsAt: '2026-10-20T03:30:00.000Z',
            endsAt: '2026-10-20T05:00:00.000Z',
          },
          {
            startsAt: '2026-10-20T18:00:00.000Z',
            endsAt: '2026-10-20T21:30:00.000Z',
          },
        ],
        [open],
      ),
    ).toMatchObject({ startHour: 5, endHour: 24 });
  });

  it('is not stretched by a job that runs overnight', () => {
    expect(
      calendarBoundsFor(
        [
          {
            startsAt: '2026-10-20T10:00:00.000Z',
            endsAt: '2026-10-21T10:00:00.000Z',
          },
        ],
        [],
      ),
    ).toMatchObject({ startHour: 7, endHour: 19 });
  });
});

describe('isOpenAt', () => {
  const hours = { opensAt: '12:00', closesAt: '20:00', name: null };
  it('includes the opening time and excludes the closing time', () => {
    expect(isOpenAt(hours, '11:30')).toBe(false);
    expect(isOpenAt(hours, '12:00')).toBe(true);
    expect(isOpenAt(hours, '19:30')).toBe(true);
    expect(isOpenAt(hours, '20:00')).toBe(false);
  });
  it('is never open on a closed day', () => {
    expect(
      isOpenAt({ opensAt: null, closesAt: null, name: 'Julafton' }, '12:00'),
    ).toBe(false);
  });
});
