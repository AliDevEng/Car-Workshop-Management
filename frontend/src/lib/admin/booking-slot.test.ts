import { describe, expect, it } from 'vitest';
import { slotInstants, slotProblem, type SlotDraft } from './booking-slot';

const slot: SlotDraft = {
  date: '2026-01-12',
  startTime: '09:00',
  durationMinutes: 90,
  assignedUserId: null,
};

function endOf(changes: Partial<SlotDraft>): string | undefined {
  return slotInstants({ ...slot, ...changes })?.endsAt.toISOString();
}

describe('slotInstants', () => {
  it('ends the duration after the start', () => {
    expect(endOf({})).toBe('2026-01-12T09:30:00.000Z');
  });

  it('rolls over midnight', () => {
    expect(endOf({ startTime: '23:30', durationMinutes: 60 })).toBe(
      '2026-01-12T23:30:00.000Z',
    );
  });

  it('keeps the length of a job across a clock change', () => {
    // 01:30 plus an hour is 03:30 on the clock that night.
    expect(
      endOf({ date: '2026-03-29', startTime: '01:30', durationMinutes: 60 }),
    ).toBe('2026-03-29T01:30:00.000Z');
  });

  it('is nothing without a date', () => {
    expect(slotInstants({ ...slot, date: null })).toBeNull();
  });
});

describe('slotProblem', () => {
  it('asks for a date, refuses a past time and accepts the present', () => {
    const start = new Date('2026-01-12T08:00:00.000Z');
    expect(slotProblem({ ...slot, date: null }, start)).toBe('Välj ett datum.');
    expect(slotProblem(slot, new Date(start.getTime() + 1))).toMatch(
      /passerat/,
    );
    expect(slotProblem(slot, start)).toBeNull();
  });
});
