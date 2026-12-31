'use client';

import { useState } from 'react';
import { hoursOnDate } from 'shared';
import { useSettings } from '@/lib/api/settings';
import type { SlotDraft } from './booking-slot';
import { DEFAULT_CALENDAR_GRID_BOUNDS, defaultBookingStart } from './calendar';

const DEFAULT_DURATION_MINUTES = 60;

/**
 * The time a new booking is given. What has not been chosen follows the date
 * and the opening hours, also when those arrive after the form has opened; what
 * has been chosen is never overwritten.
 */
export function useSlotDraft(initial: {
  /** `null` leaves the date to be chosen. */
  readonly date: string | null;
  readonly startTime?: string | undefined;
  readonly assignedUserId?: string | undefined;
}): {
  readonly slot: SlotDraft;
  readonly change: (change: Partial<SlotDraft>) => void;
  readonly isTouched: boolean;
} {
  const [openedAt] = useState(() => new Date());
  const [chosen, setChosen] = useState<Partial<SlotDraft>>({});
  const settings = useSettings().data;

  const date = chosen.date === undefined ? initial.date : chosen.date;
  const suggested =
    date === null
      ? null
      : defaultBookingStart(
          date,
          openedAt,
          DEFAULT_CALENDAR_GRID_BOUNDS,
          (day) =>
            settings === undefined ? null : hoursOnDate(settings, day).opensAt,
        );

  return {
    slot: {
      date: suggested?.date ?? null,
      startTime: initial.startTime ?? suggested?.startTime ?? '08:00',
      durationMinutes: DEFAULT_DURATION_MINUTES,
      assignedUserId: initial.assignedUserId ?? null,
      ...chosen,
    },
    change: (change) => {
      setChosen((current) => ({ ...current, ...change }));
    },
    isTouched: Object.keys(chosen).length > 0,
  };
}
