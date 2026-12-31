import {
  needsMechanic,
  stockholmDate,
  stockholmWallClock,
  type BookingWithRelations,
  type HoursOnDate,
} from 'shared';
import {
  DEFAULT_CALENDAR_GRID_BOUNDS,
  type CalendarGridBounds,
} from './calendar';

/**
 * How the bookings of a period are divided and arranged (F13.5). Pure, so the
 * promise that no booking is lost or counted twice can be tested without a
 * browser.
 */

/**
 * The one day a booking is shown on: the day it starts, or the first day of the
 * period for one that began earlier and is still going. `null` when it has
 * nothing to do with the period — the API answers with whole days and can
 * include the day after.
 */
export function planningDay(
  booking: Pick<BookingWithRelations, 'startsAt' | 'endsAt'>,
  days: readonly string[],
): string | null {
  const first = days[0];
  const last = days.at(-1);
  if (first === undefined || last === undefined) {
    return null;
  }
  const startDay = stockholmDate(new Date(booking.startsAt));
  if (startDay > last) {
    return null;
  }
  if (startDay >= first) {
    return startDay;
  }
  // The end is exclusive: a job until midnight does not reach the next day.
  const lastInstant = new Date(new Date(booking.endsAt).getTime() - 1);
  return stockholmDate(lastInstant) >= first ? first : null;
}

export interface PlannedBookings {
  /** Bookings with a mechanic, by day. */
  readonly byDay: ReadonlyMap<string, readonly BookingWithRelations[]>;
  readonly assignedCount: number;
  /** Work somebody still has to be given. */
  readonly unassigned: readonly BookingWithRelations[];
  /** Nobody's, and nothing left to do: cancelled, missed or finished. */
  readonly closedUnassigned: readonly BookingWithRelations[];
}

/**
 * Every booking of the period in exactly one place: on its mechanic's day, or
 * in the queue. The mechanic filter narrows the days and never the queue, so
 * work nobody has taken cannot be filtered out of sight.
 */
export function planBookings(
  bookings: readonly BookingWithRelations[],
  days: readonly string[],
  mechanicId: string | null,
): PlannedBookings {
  const byDay = new Map<string, BookingWithRelations[]>(
    days.map((day) => [day, []]),
  );
  const unassigned: BookingWithRelations[] = [];
  const closedUnassigned: BookingWithRelations[] = [];
  let assignedCount = 0;

  for (const booking of bookings) {
    const day = planningDay(booking, days);
    if (day === null) {
      continue;
    }
    if (booking.assignedUserId === null) {
      (needsMechanic(booking) ? unassigned : closedUnassigned).push(booking);
    } else if (mechanicId === null || booking.assignedUserId === mechanicId) {
      byDay.get(day)?.push(booking);
      assignedCount += 1;
    }
  }
  return { byDay, assignedCount, unassigned, closedUnassigned };
}

// --- Overlaps ----------------------------------------------------------------

/** Something occupying rows `start` up to, not including, `end`. */
export interface Span<Item> {
  readonly item: Item;
  readonly start: number;
  readonly end: number;
}

export interface PlacedSpan<Item> extends Span<Item> {
  readonly lane: number;
  /** How many lanes share the width here, counting the overflow's. */
  readonly laneCount: number;
}

/** What did not fit, behind one control in the last lane. */
export interface OverflowSpan<Item> {
  readonly start: number;
  readonly end: number;
  readonly lane: number;
  readonly laneCount: number;
  /** The ones the control stands in for. */
  readonly hidden: readonly Item[];
  /** Everything in the interval, for the list the control opens. */
  readonly all: readonly Item[];
}

export interface OverlapLayout<Item> {
  readonly placed: readonly PlacedSpan<Item>[];
  readonly overflow: readonly OverflowSpan<Item>[];
}

/** Spans that overlap, directly or through one another, share the width. */
function clusters<Item>(spans: readonly Span<Item>[]): Span<Item>[][] {
  const ordered = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const groups: Span<Item>[][] = [];
  let reach = Number.NEGATIVE_INFINITY;
  for (const span of ordered) {
    const current = groups.at(-1);
    if (current === undefined || span.start >= reach) {
      groups.push([span]);
      reach = span.end;
    } else {
      current.push(span);
      reach = Math.max(reach, span.end);
    }
  }
  return groups;
}

function layoutCluster<Item>(
  cluster: readonly Span<Item>[],
  maxLanes: number,
): OverlapLayout<Item> {
  const laneEnds: number[] = [];
  const laned = cluster.map((span) => {
    const free = laneEnds.findIndex((end) => end <= span.start);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = span.end;
    return { ...span, lane };
  });

  if (laneEnds.length <= maxLanes) {
    const laneCount = laneEnds.length;
    return { placed: laned.map((s) => ({ ...s, laneCount })), overflow: [] };
  }

  // The last lane is given to the overflow.
  const visible = maxLanes - 1;
  const overflow = clusters(laned.filter((span) => span.lane >= visible)).map(
    (hidden) => {
      const start = Math.min(...hidden.map((span) => span.start));
      const end = Math.max(...hidden.map((span) => span.end));
      return {
        start,
        end,
        lane: visible,
        laneCount: maxLanes,
        hidden: hidden.map((span) => span.item),
        all: cluster
          .filter((span) => span.start < end && span.end > start)
          .map((span) => span.item),
      };
    },
  );
  return {
    placed: laned
      .filter((span) => span.lane < visible)
      .map((span) => ({ ...span, laneCount: maxLanes })),
    overflow,
  };
}

/**
 * Side-by-side lanes for what overlaps, and at most `maxLanes` of them: what
 * does not fit at a readable width is gathered instead of drawn. Every item is
 * either placed or in exactly one overflow's `hidden`.
 */
export function layoutOverlaps<Item>(
  spans: readonly Span<Item>[],
  maxLanes: number,
): OverlapLayout<Item> {
  const lanes = Math.max(1, Math.floor(maxLanes));
  const parts = clusters(spans).map((cluster) => layoutCluster(cluster, lanes));
  return {
    placed: parts.flatMap((part) => part.placed),
    overflow: parts.flatMap((part) => part.overflow),
  };
}

// --- The hours the grid shows ------------------------------------------------

/** The hour of `HH:MM`, read by position. */
function hourOf(time: string): number {
  return Number(time.slice(0, 2));
}

/** The first whole hour at or after `HH:MM`. */
function hourAfter(time: string): number {
  return hourOf(time) + (time.slice(3, 5) === '00' ? 0 : 1);
}

/** Wide enough for the opening hours and for every booking of the period. */
export function calendarBoundsFor(
  bookings: readonly Pick<BookingWithRelations, 'startsAt' | 'endsAt'>[],
  hours: readonly HoursOnDate[],
): CalendarGridBounds {
  let { startHour, endHour } = DEFAULT_CALENDAR_GRID_BOUNDS;
  for (const { opensAt, closesAt } of hours) {
    if (opensAt !== null && closesAt !== null) {
      startHour = Math.min(startHour, hourOf(opensAt));
      endHour = Math.max(endHour, hourAfter(closesAt));
    }
  }
  for (const booking of bookings) {
    const start = stockholmWallClock(new Date(booking.startsAt));
    const end = stockholmWallClock(new Date(booking.endsAt));
    // One that runs past midnight is clipped, not given a 24-hour grid.
    if (start.slice(0, 10) === end.slice(0, 10)) {
      startHour = Math.min(startHour, hourOf(start.slice(11)));
      endHour = Math.max(endHour, hourAfter(end.slice(11)));
    }
  }
  return { ...DEFAULT_CALENDAR_GRID_BOUNDS, startHour, endHour };
}

/** Whether a wall-clock time falls inside the opening hours. */
export function isOpenAt(hours: HoursOnDate, time: string): boolean {
  return (
    hours.opensAt !== null &&
    hours.closesAt !== null &&
    hours.opensAt <= time &&
    time < hours.closesAt
  );
}
