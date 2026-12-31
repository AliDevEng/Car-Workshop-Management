'use client';

import { formatInTimeZone } from 'date-fns-tz';
import { sv } from 'date-fns/locale';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  WORKSHOP_TIMEZONE,
  stockholmDate,
  stockholmWallClock,
  type BookingWithRelations,
  type HoursOnDate,
  type UserSummary,
} from 'shared';
import {
  calendarHourLabel,
  calendarRowSpan,
  calendarSlotCount,
  calendarSlotToLocalTime,
  isPastLocalDateTime,
  isWeekendLocalDate,
  type CalendarGridBounds,
} from '@/lib/admin/calendar';
import {
  isOpenAt,
  layoutOverlaps,
  type OverflowSpan,
} from '@/lib/admin/planning';
import { useElementWidth } from '@/lib/admin/use-element-width';
import { useMatchMedia } from '@/lib/admin/use-match-media';
import { capitalise } from '@/lib/format/date';
import { cn } from '@/lib/utils';
import { BookingBlock } from './booking-block';
import { draggedBookingId } from './drag';
import { hoursLabel } from './hours-label';
import { OverflowDialog, type OverflowList } from './overflow-dialog';

const HOURS_COLUMN_PX = 56;
/** A half hour, and tall enough to hit with a finger where one is used. */
const SLOT_PX = 36;
const TOUCH_SLOT_PX = 48;
/** The least a block can be and still show a registration number. */
const MIN_LANE_PX = 64;
const NARROW_LANE_PX = 104;

/** A column is a day in the week view and a mechanic in the day view. */
export interface GridColumn {
  readonly key: string;
  readonly day: string;
  /** `null` when the column holds everyone's work. */
  readonly mechanic: UserSummary | null;
  readonly bookings: readonly BookingWithRelations[];
  readonly hours: HoursOnDate | null;
}

export interface BookingDrop {
  readonly bookingId: string;
  readonly day: string;
  readonly startTime: string;
  /** Absent in the week view, where a drop says nothing about whose it is. */
  readonly mechanicId?: string;
}

interface GridSizes {
  readonly bounds: CalendarGridBounds;
  readonly slotPx: number;
  readonly maxLanes: number;
  readonly lanePx: (laneCount: number) => number;
}

function shortDayLabel(day: string): string {
  return capitalise(
    formatInTimeZone(`${day}T12:00:00.000Z`, WORKSHOP_TIMEZONE, 'EEE d/M', {
      locale: sv,
    }),
  );
}

function lanePosition(lane: number, laneCount: number) {
  return {
    width: `calc(${String(100 / laneCount)}% - 2px)`,
    marginLeft: `${String((lane * 100) / laneCount)}%`,
  };
}

function ColumnHeader({
  column,
  today,
  onDayOpen,
}: {
  readonly column: GridColumn;
  readonly today: string;
  readonly onDayOpen: (day: string) => void;
}) {
  const { day, mechanic } = column;
  const className =
    'sticky top-0 z-30 flex h-12 w-full flex-col items-center justify-center border-b border-border bg-card px-1 text-sm font-medium';
  if (mechanic !== null) {
    return (
      <h3 className={className}>
        <span className="max-w-full truncate" title={mechanic.name}>
          {mechanic.name}
        </span>
      </h3>
    );
  }
  const hours = hoursLabel(column.hours);
  return (
    <button
      type="button"
      className={cn(
        className,
        'hover:bg-accent focus-visible:-outline-offset-2',
        isWeekendLocalDate(day) && 'text-status-oxide',
        day === today && 'shadow-[inset_0_-3px_0_var(--primary)]',
      )}
      aria-current={day === today ? 'date' : undefined}
      onClick={() => {
        onDayOpen(day);
      }}
    >
      <span>{shortDayLabel(day)}</span>
      {hours === null ? null : (
        <span className="max-w-full truncate text-[0.6875rem] font-normal text-muted-foreground">
          {hours}
        </span>
      )}
      <span className="sr-only">Visa dagen</span>
    </button>
  );
}

/** How far down the grid the present moment is, or `null` outside it. */
function nowOffsetPx(now: Date, { bounds, slotPx }: GridSizes): number | null {
  const time = stockholmWallClock(now).slice(11);
  const minutes =
    Number(time.slice(0, 2)) * 60 +
    Number(time.slice(3, 5)) -
    bounds.startHour * 60;
  return minutes < 0 || minutes >= (bounds.endHour - bounds.startHour) * 60
    ? null
    : (minutes / bounds.slotMinutes) * slotPx;
}

function ColumnBody({
  column,
  sizes,
  now,
  onOpen,
  onDrop,
  onOverflow,
}: {
  readonly column: GridColumn;
  readonly sizes: GridSizes;
  readonly now: Date;
  readonly onOpen: (booking: BookingWithRelations) => void;
  readonly onDrop: (drop: BookingDrop) => void;
  readonly onOverflow: (list: OverflowList) => void;
}) {
  const [target, setTarget] = useState<number | null>(null);
  const { bounds, slotPx } = sizes;
  const { day, mechanic, hours } = column;
  const slotCount = calendarSlotCount(bounds);
  const isWeekend = isWeekendLocalDate(day);
  const nowPx = day === stockholmDate(now) ? nowOffsetPx(now, sizes) : null;

  // On the drawn rows, not the clock: two short jobs in one half hour do not
  // overlap in time, but they would on the screen.
  const { placed, overflow } = layoutOverlaps(
    column.bookings.map((booking) => {
      const span = calendarRowSpan(
        booking.startsAt,
        booking.endsAt,
        day,
        bounds,
      );
      return { item: booking, start: span.rowStart, end: span.rowEnd };
    }),
    sizes.maxLanes,
  );

  /**
   * The row under the pointer, from its position. The element under it may be
   * another booking, and dropping on one has to reach the server's constraint
   * rather than nothing at all. `null` for a time that has passed.
   */
  function rowUnder(event: DragEvent<HTMLDivElement>): number | null {
    const { top } = event.currentTarget.getBoundingClientRect();
    const row = Math.min(
      Math.max(Math.floor((event.clientY - top) / slotPx), 0),
      slotCount - 1,
    );
    const time = calendarSlotToLocalTime(row, bounds);
    return isPastLocalDateTime(`${day}T${time}`, now) ? null : row;
  }

  function openOverflow({
    start,
    end,
    all,
  }: OverflowSpan<BookingWithRelations>) {
    const from = calendarSlotToLocalTime(start - 1, bounds);
    const until =
      end > slotCount
        ? calendarHourLabel(bounds.endHour)
        : calendarSlotToLocalTime(end - 1, bounds);
    onOverflow({
      title: `${shortDayLabel(day)}, ${from}–${until}`,
      bookings: all,
    });
  }

  return (
    <div
      className="relative grid grid-cols-1"
      style={{
        gridTemplateRows: `repeat(${String(slotCount)}, ${String(slotPx)}px)`,
      }}
      onDragOver={(event) => {
        const row = rowUnder(event);
        setTarget(row);
        if (row !== null) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        }
      }}
      onDragLeave={() => {
        setTarget(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setTarget(null);
        const row = rowUnder(event);
        const bookingId = draggedBookingId(event);
        if (row !== null && bookingId !== '') {
          onDrop({
            bookingId,
            day,
            startTime: calendarSlotToLocalTime(row, bounds),
            ...(mechanic === null ? {} : { mechanicId: mechanic.id }),
          });
        }
      }}
    >
      {Array.from({ length: slotCount }, (_, row) => {
        const time = calendarSlotToLocalTime(row, bounds);
        return (
          <div
            key={time}
            style={{ gridColumn: 1, gridRow: row + 1 }}
            className={cn(
              'border-b border-border/40',
              isWeekend && 'bg-oxide/4',
              isPastLocalDateTime(`${day}T${time}`, now) && 'bg-muted/50',
              hours !== null && !isOpenAt(hours, time) && 'bg-muted',
              target === row && 'bg-signal/20',
            )}
          />
        );
      })}

      {placed.map(({ item: booking, start, end, lane, laneCount }) => (
        <BookingBlock
          key={booking.id}
          booking={booking}
          isClipped={
            calendarRowSpan(booking.startsAt, booking.endsAt, day, bounds)
              .clipped
          }
          isNarrow={sizes.lanePx(laneCount) < NARROW_LANE_PX}
          isShort={end - start === 1}
          showsMechanic={mechanic === null}
          onOpen={onOpen}
          style={{
            gridColumn: 1,
            gridRow: `${String(start)} / ${String(end)}`,
            ...lanePosition(lane, laneCount),
          }}
        />
      ))}

      {overflow.map((span) => (
        <button
          key={`${String(span.start)}-${String(span.end)}`}
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            openOverflow(span);
          }}
          style={{
            gridColumn: 1,
            gridRow: `${String(span.start)} / ${String(span.end)}`,
            ...lanePosition(span.lane, span.laneCount),
          }}
          className="z-10 m-px flex min-w-0 items-center justify-center overflow-hidden rounded-sharp border border-dashed border-input bg-secondary px-0.5 text-center text-xs leading-tight font-medium break-words hover:bg-accent focus-visible:z-20"
        >
          {span.lane === 0 ? '' : '+'}
          {span.hidden.length}{' '}
          {span.hidden.length === 1 ? 'bokning' : 'bokningar'}
        </button>
      ))}

      {nowPx === null ? null : (
        <div
          aria-hidden="true"
          data-testid="current-time"
          style={{ top: nowPx }}
          className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-primary"
        />
      )}
    </div>
  );
}

/**
 * The hours down the side and one column per day or per mechanic (F13.5).
 *
 * Both axes scroll inside this box, with the headers and the hours stuck to
 * its edges. Bookings that overlap share the width of their column down to
 * {@link MIN_LANE_PX}; past that they are gathered behind a button that lists
 * them, rather than drawn too thin to read.
 */
export function CalendarGrid({
  columns,
  bounds,
  minColumnPx,
  now,
  onOpen,
  onDrop,
  onDayOpen,
}: {
  readonly columns: readonly GridColumn[];
  readonly bounds: CalendarGridBounds;
  readonly minColumnPx: number;
  readonly now: Date;
  readonly onOpen: (booking: BookingWithRelations) => void;
  readonly onDrop: (drop: BookingDrop) => void;
  readonly onDayOpen: (day: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const boxWidth = useElementWidth(boxRef);
  const slotPx = useMatchMedia('(pointer: coarse)') ? TOUCH_SLOT_PX : SLOT_PX;
  const [overflowList, setOverflowList] = useState<OverflowList | null>(null);

  const today = stockholmDate(now);
  const columnPx = Math.max(
    minColumnPx,
    ((boxWidth ?? 0) - HOURS_COLUMN_PX) / columns.length,
  );
  const sizes: GridSizes = {
    bounds,
    slotPx,
    maxLanes: Math.floor(columnPx / MIN_LANE_PX),
    lanePx: (laneCount) => columnPx / laneCount,
  };
  const todayIndex = columns.findIndex((column) => column.day === today);
  const opensAt = columns
    .map((column) => column.hours?.opensAt ?? null)
    .filter((time) => time !== null)
    .toSorted()[0];

  // Start where the day is, not at the top of the widest hours: once, so that
  // a refetch or the clock never moves what somebody is looking at.
  const hasScrolled = useRef(false);
  useEffect(() => {
    const box = boxRef.current;
    if (box === null || boxWidth === null || hasScrolled.current) {
      return;
    }
    hasScrolled.current = true;
    const hour =
      todayIndex === -1
        ? Number(opensAt?.slice(0, 2) ?? bounds.startHour)
        : Number(stockholmWallClock(now).slice(11, 13)) - 1;
    box.scrollTop =
      (Math.max(hour - bounds.startHour, 0) * 60 * slotPx) / bounds.slotMinutes;
    box.scrollLeft = Math.max(todayIndex, 0) * columnPx;
  }, [boxWidth, bounds, columnPx, now, opensAt, slotPx, todayIndex]);

  return (
    <div
      ref={boxRef}
      className="max-h-[max(24rem,calc(100dvh-16rem))] min-w-0 overflow-auto rounded-sharp border border-border"
    >
      <div
        className="flex"
        style={{ width: HOURS_COLUMN_PX + columns.length * columnPx }}
      >
        <div
          className="sticky left-0 z-40 shrink-0 bg-card"
          style={{ width: HOURS_COLUMN_PX }}
        >
          <div className="sticky top-0 z-10 h-12 border-b border-border bg-card" />
          {Array.from(
            { length: bounds.endHour - bounds.startHour },
            (_, index) => (
              <div
                key={index}
                style={{ height: (60 / bounds.slotMinutes) * slotPx }}
                className="border-b border-border/60 pt-0.5 pr-1.5 text-right text-xs text-muted-foreground tabular-nums"
              >
                {calendarHourLabel(bounds.startHour + index)}
              </div>
            ),
          )}
        </div>

        {columns.map((column) => (
          <div
            key={column.key}
            role="group"
            aria-label={
              column.mechanic === null
                ? shortDayLabel(column.day)
                : column.mechanic.name
            }
            className="min-w-0 flex-1 basis-0 border-l border-border"
          >
            <ColumnHeader column={column} today={today} onDayOpen={onDayOpen} />
            <ColumnBody
              column={column}
              sizes={sizes}
              now={now}
              onOpen={onOpen}
              onDrop={onDrop}
              onOverflow={setOverflowList}
            />
          </div>
        ))}
      </div>

      {overflowList === null ? null : (
        <OverflowDialog
          list={overflowList}
          onClose={() => {
            setOverflowList(null);
          }}
          onOpen={(booking) => {
            // The list makes way: two layers on a phone are one too many.
            setOverflowList(null);
            onOpen(booking);
          }}
        />
      )}
    </div>
  );
}
