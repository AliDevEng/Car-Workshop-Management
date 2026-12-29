import { z } from 'zod';
import {
  openingHoursSchema,
  specialDaysSchema,
  WEEKDAYS,
  workshopDetailsInputSchema,
  type SettingsResponse,
  type UpdateSettingsInput,
} from 'shared';

/** The three settings groups the company-details form edits (§6.9). */
export const companyDetailsFormSchema = z.object({
  workshop: workshopDetailsInputSchema,
  openingHours: openingHoursSchema,
  specialDays: specialDaysSchema,
});
export type CompanyDetails = z.output<typeof companyDetailsFormSchema>;

export function toFormValues(settings: SettingsResponse): CompanyDetails {
  return {
    workshop: settings.workshop,
    openingHours: settings.openingHours.toSorted(
      (first, second) =>
        WEEKDAYS.indexOf(first.weekday) - WEEKDAYS.indexOf(second.weekday),
    ),
    specialDays: settings.specialDays.toSorted((first, second) =>
      first.date.localeCompare(second.date),
    ),
  };
}

function differs(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) !== JSON.stringify(second);
}

/**
 * The `PATCH` body: only the groups that were edited, each with the version it
 * was read at, so an edit elsewhere is refused rather than overwritten.
 * `null` when there is nothing to save.
 */
export function changedGroups(
  before: CompanyDetails,
  after: CompanyDetails,
  readAt: SettingsResponse['updatedAt'],
): UpdateSettingsInput | null {
  const workshop = differs(before.workshop, after.workshop);
  const openingHours = differs(before.openingHours, after.openingHours);
  const specialDays = differs(before.specialDays, after.specialDays);
  if (!workshop && !openingHours && !specialDays) {
    return null;
  }

  return {
    ...(workshop ? { workshop: after.workshop } : {}),
    ...(openingHours ? { openingHours: after.openingHours } : {}),
    ...(specialDays ? { specialDays: after.specialDays } : {}),
    expectedUpdatedAt: {
      ...(workshop ? { workshop: readAt.workshop } : {}),
      ...(openingHours ? { openingHours: readAt.openingHours } : {}),
      ...(specialDays ? { specialDays: readAt.specialDays } : {}),
    },
  };
}
