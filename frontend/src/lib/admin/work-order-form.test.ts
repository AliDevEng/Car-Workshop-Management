import { describe, expect, it } from 'vitest';
import {
  firstWorkOrderProblem,
  toCreateWorkOrderInput,
  workOrderProblems,
  workOrderProblemsFromApi,
  type WorkOrderDraft,
} from './work-order-form';

const draft: WorkOrderDraft = {
  vehicleId: 'v1',
  customerId: 'c1',
  bookingId: null,
  description: 'Byte av bromsar',
  odometerKmIn: null,
  isOdometerUnreadable: false,
  assignedUserId: null,
  note: '',
};

describe('workOrderProblems', () => {
  it('needs a vehicle, a customer and a description, and nothing else', () => {
    expect(workOrderProblems(draft)).toEqual({});
  });

  it('asks for a customer when the vehicle has no owner', () => {
    expect(
      Object.keys(workOrderProblems({ ...draft, customerId: null })),
    ).toEqual(['customer']);
  });

  it('asks for the vehicle first, because the owner comes with it', () => {
    const problems = workOrderProblems({
      ...draft,
      vehicleId: null,
      customerId: null,
      description: ' ',
    });
    expect(Object.keys(problems)).toEqual(['vehicle', 'description']);
    expect(firstWorkOrderProblem(problems)).toBe('vehicle');
  });

  it('does not take an unreadable reading for an empty one', () => {
    expect(
      workOrderProblems({ ...draft, isOdometerUnreadable: true }),
    ).toHaveProperty('odometer');
  });

  it('says so when a text is too long', () => {
    const problems = workOrderProblems({
      ...draft,
      description: 'x'.repeat(501),
      note: 'x'.repeat(4001),
    });
    expect(problems.description).toMatch(/500 tecken/);
    expect(problems.note).toMatch(/4000 tecken/);
  });
});

describe('toCreateWorkOrderInput', () => {
  it('leaves out what was not filled in', () => {
    expect(toCreateWorkOrderInput(draft)).toEqual({
      vehicleId: 'v1',
      customerId: 'c1',
      description: 'Byte av bromsar',
    });
  });

  it('sends everything that was', () => {
    expect(
      toCreateWorkOrderInput({
        ...draft,
        bookingId: 'b1',
        description: ' Byte av bromsar ',
        odometerKmIn: 12_345,
        assignedUserId: 'm1',
        note: ' Ring först ',
      }),
    ).toEqual({
      vehicleId: 'v1',
      customerId: 'c1',
      bookingId: 'b1',
      description: 'Byte av bromsar',
      odometerKmIn: 12_345,
      assignedUserId: 'm1',
      internalNote: 'Ring först',
    });
  });
});

describe('workOrderProblemsFromApi', () => {
  it('puts a refusal on its field and ignores what it does not know', () => {
    expect(
      workOrderProblemsFromApi([
        { path: 'customerId', message: 'Kunden kunde inte hittas.' },
        { path: 'something.else', message: 'Okänt.' },
      ]),
    ).toEqual({ customer: 'Kunden kunde inte hittas.' });
  });
});
