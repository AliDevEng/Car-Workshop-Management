import { describe, expect, it } from 'vitest';
import {
  bookingProblems,
  firstProblem,
  problemsFromApi,
  toCreateBookingInput,
  type BookingDraft,
} from './booking-form';

const NOW = new Date('2026-10-20T06:00:00.000Z');
const draft: BookingDraft = {
  customer: { mode: 'NEW', name: 'Anna Andersson', phone: '070-555 12 34' },
  slot: {
    date: '2026-10-20',
    startTime: '12:00',
    durationMinutes: 60,
    assignedUserId: null,
  },
  vehicle: { mode: 'NONE' },
  email: '',
  note: '',
};
const newCar = {
  mode: 'NEW',
  registrationNumber: 'ABC 123',
  make: undefined,
  model: undefined,
  modelYear: '',
} as const;

describe('bookingProblems', () => {
  it('needs a name, a number and a time, and nothing else', () => {
    expect(bookingProblems(draft, NOW)).toEqual({});
  });

  it('names every field that is missing, the topmost first', () => {
    const problems = bookingProblems(
      {
        ...draft,
        customer: { mode: 'NEW', name: ' ', phone: '' },
        slot: { ...draft.slot, date: null },
        vehicle: { ...newCar, registrationNumber: '' },
      },
      NOW,
    );
    expect(Object.keys(problems)).toEqual(['name', 'phone', 'date', 'regnr']);
    expect(firstProblem(problems)).toBe('name');
  });

  it('refuses a time that has passed', () => {
    const slot = { ...draft.slot, startTime: '07:30' };
    expect(bookingProblems({ ...draft, slot }, NOW).date).toMatch(/passerat/);
  });

  it.each(['14', '2014abc', '1899', '2101'])(
    'does not guess what the year %s means',
    (modelYear) => {
      expect(
        bookingProblems({ ...draft, vehicle: { ...newCar, modelYear } }, NOW),
      ).toHaveProperty('model-year');
    },
  );

  it('wants a choice when an existing record was asked for', () => {
    expect(
      Object.keys(
        bookingProblems(
          {
            ...draft,
            customer: { mode: 'EXISTING', customerId: null },
            vehicle: { mode: 'EXISTING', vehicleId: null },
          },
          NOW,
        ),
      ),
    ).toEqual(['customer', 'vehicle']);
  });
});

describe('toCreateBookingInput', () => {
  it('sends the local time as an instant', () => {
    expect(toCreateBookingInput(draft)).toEqual({
      startsAt: '2026-10-20T10:00:00.000Z',
      endsAt: '2026-10-20T11:00:00.000Z',
      customer: { mode: 'NEW', name: 'Anna Andersson', phone: '070-555 12 34' },
      vehicle: { mode: 'NONE' },
    });
  });

  it('leaves out a model that has no make', () => {
    const vehicle = { ...newCar, model: 'V70', modelYear: '2014' };
    expect(toCreateBookingInput({ ...draft, vehicle }).vehicle).toEqual({
      mode: 'NEW',
      registrationNumber: 'ABC 123',
      modelYear: 2014,
    });
  });
});

describe('problemsFromApi', () => {
  it('puts a refusal on its field and ignores what it does not know', () => {
    expect(
      problemsFromApi([
        { path: 'vehicle.registrationNumber', message: 'Fel nummer.' },
        { path: 'something.else', message: 'Okänt.' },
      ]),
    ).toEqual({ regnr: 'Fel nummer.' });
  });
});
