'use client';

import {
  hoursOnDate,
  type BookingWithRelations,
  type UserSummary,
} from 'shared';
import type { CalendarView } from '@/lib/admin/admin-urls';
import { calendarBoundsFor, planBookings } from '@/lib/admin/planning';
import { useSettings } from '@/lib/api/settings';
import { cn } from '@/lib/utils';
import { Agenda } from './agenda';
import {
  CalendarGrid,
  type BookingDrop,
  type GridColumn,
} from './calendar-grid';
import { UnassignedQueue } from './unassigned-queue';

/** Two readable blocks side by side in a week, three in a mechanic's day. */
const MIN_WEEK_COLUMN_PX = 132;
const MIN_DAY_COLUMN_PX = 200;

/** The roster, and whoever has work that day without being on it any more. */
function mechanicsWithWork(
  roster: readonly UserSummary[],
  bookings: readonly BookingWithRelations[],
): readonly UserSummary[] {
  const mechanics = new Map(roster.map((user) => [user.id, user]));
  for (const { assignedUser } of bookings) {
    if (assignedUser !== null && !mechanics.has(assignedUser.id)) {
      mechanics.set(assignedUser.id, assignedUser);
    }
  }
  return [...mechanics.values()];
}

/** The period in the chosen view, with what nobody has been given beside it. */
export function CalendarSection({
  view,
  days,
  bookings,
  roster,
  mechanicId,
  now,
  today,
  onOpen,
  onDrop,
  onDayOpen,
}: {
  readonly view: CalendarView;
  readonly days: readonly string[];
  readonly bookings: readonly BookingWithRelations[];
  readonly roster: readonly UserSummary[];
  readonly mechanicId: string | null;
  readonly now: Date;
  readonly today: string;
  readonly onOpen: (booking: BookingWithRelations) => void;
  readonly onDrop: (drop: BookingDrop) => void;
  readonly onDayOpen: (day: string) => void;
}) {
  const settings = useSettings().data;
  const plan = planBookings(bookings, days, mechanicId);
  const hoursOn = (day: string) =>
    settings === undefined ? null : hoursOnDate(settings, day);

  const assigned = [...plan.byDay.values()].flat();
  const columns: readonly GridColumn[] =
    view === 'dag'
      ? days.flatMap((day) =>
          mechanicsWithWork(roster, assigned)
            .filter((user) => mechanicId === null || user.id === mechanicId)
            .map((mechanic) => ({
              key: mechanic.id,
              day,
              mechanic,
              bookings: assigned.filter(
                (booking) => booking.assignedUserId === mechanic.id,
              ),
              hours: hoursOn(day),
            })),
        )
      : days.map((day) => ({
          key: day,
          day,
          mechanic: null,
          bookings: plan.byDay.get(day) ?? [],
          hours: hoursOn(day),
        }));

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-4',
        view === 'dag' &&
          'xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:*:first:order-last',
      )}
    >
      <UnassignedQueue
        bookings={plan.unassigned}
        closed={plan.closedUnassigned}
        showsDate={days.length > 1}
        isBesideGrid={view === 'dag'}
        onOpen={onOpen}
      />
      {view === 'lista' ? (
        <Agenda
          days={days}
          today={today}
          byDay={plan.byDay}
          hoursOn={hoursOn}
          onOpen={onOpen}
        />
      ) : columns.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Det finns ingen mekaniker att visa.
        </p>
      ) : (
        <CalendarGrid
          columns={columns}
          bounds={calendarBoundsFor(
            assigned,
            days.map(hoursOn).filter((hours) => hours !== null),
          )}
          minColumnPx={view === 'dag' ? MIN_DAY_COLUMN_PX : MIN_WEEK_COLUMN_PX}
          now={now}
          onOpen={onOpen}
          onDrop={onDrop}
          onDayOpen={onDayOpen}
        />
      )}
    </div>
  );
}
