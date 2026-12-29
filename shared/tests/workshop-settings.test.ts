import { describe, expect, it } from 'vitest';
import {
  specialDaySchema,
  specialDaysSchema,
  upcomingSpecialDays,
} from '../src/index.js';

const closed = {
  date: '2026-12-24',
  name: 'Julafton',
  opensAt: null,
  closesAt: null,
};

describe('special days (§6.9)', () => {
  it('accepts a closed day and a day with shorter hours', () => {
    expect(specialDaySchema.parse(closed)).toEqual(closed);
    expect(
      specialDaySchema.parse({ ...closed, opensAt: '10:00', closesAt: '13:00' })
        .closesAt,
    ).toBe('13:00');
  });

  it.each([
    ['only an opening time', { opensAt: '10:00' }],
    ['closing before opening', { opensAt: '13:00', closesAt: '10:00' }],
    ['an empty name', { name: '  ' }],
    ['a date that does not exist', { date: '2026-02-30' }],
  ])('rejects %s', (_label, override) => {
    expect(specialDaySchema.safeParse({ ...closed, ...override }).success).toBe(
      false,
    );
  });

  it('rejects the same date twice, in Swedish', () => {
    const result = specialDaysSchema.safeParse([
      closed,
      { ...closed, name: 'Julafton igen' },
    ]);

    expect(result.error?.issues).toMatchObject([
      { message: 'Samma datum finns redan i listan.', path: [1, 'date'] },
    ]);
  });

  it('lists today and later in date order, leaving out past days', () => {
    const days = specialDaysSchema.parse([
      { ...closed, date: '2027-03-27', name: 'Påskafton' },
      { ...closed, date: '2026-06-19', name: 'Midsommarafton' },
      closed,
    ]);

    expect(
      upcomingSpecialDays(days, '2026-12-24').map((day) => day.name),
    ).toEqual(['Julafton', 'Påskafton']);
  });
});
