'use client';

import type { UserSummary } from 'shared';
import { DatePicker } from '@/components/form/date-picker';
import { TimePicker } from '@/components/form/time-picker';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BOOKING_DURATION_OPTIONS_MINUTES,
  formatDurationMinutes,
} from '@/lib/admin/calendar';
import type { SlotDraft } from '@/lib/admin/booking-slot';
import { useUserRoster } from '@/lib/api/users';

const UNASSIGNED = 'UNASSIGNED';

/** Date, start, length and mechanic: the same four fields wherever a booking is
 * given a time. */
export function SlotFields({
  idPrefix,
  slot,
  onChange,
  problem,
  currentMechanic = null,
}: {
  readonly idPrefix: string;
  readonly slot: SlotDraft;
  readonly onChange: (change: Partial<SlotDraft>) => void;
  /** Shown under the fields and tied to the date and the start. */
  readonly problem: string | null;
  /** Kept as a choice even when the account has since been closed. */
  readonly currentMechanic?: UserSummary | null;
}) {
  const rosterQuery = useUserRoster();
  const roster = rosterQuery.data?.data ?? [];
  const mechanics =
    currentMechanic === null ||
    roster.some((user) => user.id === currentMechanic.id)
      ? roster
      : [...roster, currentMechanic];
  // A length that is not one of the usual ones is shown as it is. Rounding it
  // would change the booking the next time somebody saved it.
  const durations = [
    ...new Set<number>([
      ...BOOKING_DURATION_OPTIONS_MINUTES,
      slot.durationMinutes,
    ]),
  ].sort((a, b) => a - b);
  const problemId = `${idPrefix}-slot-problem`;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            id={`${idPrefix}-date-label`}
            htmlFor={`${idPrefix}-date`}
            className="text-sm font-medium"
          >
            Datum
          </label>
          <DatePicker
            id={`${idPrefix}-date`}
            value={slot.date}
            onChange={(date) => {
              onChange({ date });
            }}
            disablePast
            aria-labelledby={`${idPrefix}-date-label ${idPrefix}-date`}
            aria-invalid={problem === null ? undefined : true}
            aria-describedby={problem === null ? undefined : problemId}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${idPrefix}-time`} className="text-sm font-medium">
            Starttid
          </label>
          <TimePicker
            id={`${idPrefix}-time`}
            label="Starttid"
            value={slot.startTime}
            onChange={(startTime) => {
              onChange({ startTime });
            }}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span id={`${idPrefix}-duration`} className="text-sm font-medium">
            Längd
          </span>
          <Select
            value={String(slot.durationMinutes)}
            onValueChange={(next) => {
              onChange({ durationMinutes: Number(next) });
            }}
          >
            <SelectTrigger
              className="w-full"
              aria-labelledby={`${idPrefix}-duration`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {durations.map((minutes) => (
                <SelectItem key={minutes} value={String(minutes)}>
                  {formatDurationMinutes(minutes)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span id={`${idPrefix}-mechanic`} className="text-sm font-medium">
            Mekaniker
          </span>
          <Select
            value={slot.assignedUserId ?? UNASSIGNED}
            onValueChange={(next) => {
              onChange({ assignedUserId: next === UNASSIGNED ? null : next });
            }}
          >
            <SelectTrigger
              className="w-full"
              aria-labelledby={`${idPrefix}-mechanic`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNASSIGNED}>Ej tilldelad</SelectItem>
              {mechanics.map((user) => (
                <SelectItem key={user.id} value={user.id}>
                  {user.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {problem === null ? null : (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {rosterQuery.isError ? (
        <p className="text-sm text-muted-foreground">
          Listan över mekaniker kunde inte hämtas. Bokningen kan sparas och
          tilldelas senare.
        </p>
      ) : null}
    </div>
  );
}
