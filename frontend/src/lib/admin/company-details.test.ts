import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPENING_HOURS,
  DEFAULT_WORKSHOP_DETAILS,
  type SettingsResponse,
} from 'shared';
import { changedGroups, toFormValues } from './company-details';

const settings: SettingsResponse = {
  workshop: DEFAULT_WORKSHOP_DETAILS,
  openingHours: DEFAULT_OPENING_HOURS,
  specialDays: [
    { date: '2027-12-24', name: 'Julafton', opensAt: null, closesAt: null },
    { date: '2027-03-27', name: 'Påskafton', opensAt: null, closesAt: null },
  ],
  operational: {
    defaultHourlyRateOre: 65_000,
    quoteValidityDays: 30,
    vehicleLookupDailyLimitStaff: 200,
    vehicleLookupDailyLimitPublic: 100,
  },
  updatedAt: {
    workshop: '2026-12-29T10:00:00.000Z',
    openingHours: null,
    specialDays: null,
    operational: null,
  },
};

describe('the company details form (F11.1)', () => {
  it('lists special days in date order', () => {
    expect(toFormValues(settings).specialDays.map((day) => day.name)).toEqual([
      'Påskafton',
      'Julafton',
    ]);
  });

  it('sends nothing when nothing was edited', () => {
    const values = toFormValues(settings);

    expect(changedGroups(values, values, settings.updatedAt)).toBeNull();
  });

  it('sends only the edited group, with the version it was read at', () => {
    const before = toFormValues(settings);
    const after = {
      ...before,
      workshop: { ...before.workshop, city: 'Lund' },
    };

    expect(changedGroups(before, after, settings.updatedAt)).toEqual({
      workshop: after.workshop,
      expectedUpdatedAt: { workshop: settings.updatedAt.workshop },
    });
  });

  it('sends an emptied list of special days, so removed days are gone', () => {
    const before = toFormValues(settings);

    expect(
      changedGroups(before, { ...before, specialDays: [] }, settings.updatedAt),
    ).toEqual({
      specialDays: [],
      expectedUpdatedAt: { specialDays: null },
    });
  });
});
