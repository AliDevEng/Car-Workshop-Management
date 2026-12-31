import { describe, expect, it } from 'vitest';
import {
  BOOKING_REQUEST_STATUSES,
  DEFAULT_OPENING_HOURS,
  hoursOnDate,
  isActionableBookingRequest,
} from '../src/index.js';

describe('isActionableBookingRequest', () => {
  it('is only for requests nobody has decided on', () => {
    expect(BOOKING_REQUEST_STATUSES.filter(isActionableBookingRequest)).toEqual(
      ['PENDING', 'SPAM'],
    );
  });
});

describe('hoursOnDate', () => {
  const hours = {
    openingHours: DEFAULT_OPENING_HOURS,
    specialDays: [
      { date: '2026-12-24', name: 'Julafton', opensAt: null, closesAt: null },
    ],
  };

  it('reads the weekday of the date', () => {
    // A Friday, a Sunday and a Monday.
    expect(hoursOnDate(hours, '2026-10-23').opensAt).toBe('12:00');
    expect(hoursOnDate(hours, '2026-10-25').opensAt).toBe('10:00');
    expect(hoursOnDate(hours, '2026-10-26').opensAt).toBe('12:00');
  });

  it('lets a special day replace the weekday', () => {
    expect(hoursOnDate(hours, '2026-12-24')).toEqual({
      opensAt: null,
      closesAt: null,
      name: 'Julafton',
    });
  });
});
