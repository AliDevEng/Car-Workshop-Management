import { stockholmWallClockToUtc } from 'shared';

/** The time and the mechanic, as the form's fields hold them. */
export interface SlotDraft {
  readonly date: string | null;
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly assignedUserId: string | null;
}

export interface SlotInstants {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** `null` while no date is chosen. */
export function slotInstants(slot: SlotDraft): SlotInstants | null {
  if (slot.date === null) {
    return null;
  }
  const startsAt = stockholmWallClockToUtc(`${slot.date}T${slot.startTime}`);
  return {
    startsAt,
    // Real minutes, so a job across a clock change keeps its length.
    endsAt: new Date(startsAt.getTime() + slot.durationMinutes * 60_000),
  };
}

export const PAST_SLOT_MESSAGE =
  'Den valda tiden har redan passerat. Välj en tid i framtiden.';

/** What is wrong with the time, or `null`. */
export function slotProblem(slot: SlotDraft, now: Date): string | null {
  const instants = slotInstants(slot);
  if (instants === null) {
    return 'Välj ett datum.';
  }
  return instants.startsAt.getTime() < now.getTime() ? PAST_SLOT_MESSAGE : null;
}
