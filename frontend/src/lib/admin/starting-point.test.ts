import { describe, expect, it } from 'vitest';
import { customerNote, linkProblems, ownerNote } from './starting-point';

const fine = {
  customer: 'FOUND',
  vehicle: 'FOUND',
  isCustomerErased: false,
} as const;

describe('linkProblems', () => {
  it('says nothing about records that were found, or not asked for', () => {
    expect(linkProblems(fine)).toEqual([]);
    expect(
      linkProblems({ ...fine, customer: 'NOT_ASKED', vehicle: 'NOT_ASKED' }),
    ).toEqual([]);
  });

  it('tells an unknown record from one that could not be read', () => {
    const [unknown] = linkProblems({ ...fine, vehicle: 'UNKNOWN' });
    const [unreadable] = linkProblems({ ...fine, vehicle: 'UNREADABLE' });
    expect(unknown).toMatch(/finns inte/);
    expect(unreadable).toMatch(/kunde inte hämtas/);
  });

  it('names both when both are wrong', () => {
    expect(
      linkProblems({ ...fine, customer: 'UNKNOWN', vehicle: 'UNKNOWN' }),
    ).toHaveLength(2);
  });

  it('asks for a customer instead of using an erased one', () => {
    expect(linkProblems({ ...fine, isCustomerErased: true })[0]).toMatch(
      /raderade/,
    );
  });
});

describe('customerNote', () => {
  it('is silent about an ordinary customer', () => {
    expect(customerNote({ isActive: true, anonymisedAt: null })).toBeNull();
  });

  it('keeps an inactive customer apart from an erased one', () => {
    expect(customerNote({ isActive: false, anonymisedAt: null })).toMatch(
      /inaktiverad/,
    );
    expect(
      customerNote({
        isActive: false,
        anonymisedAt: '2026-10-01T10:00:00.000Z',
      }),
    ).toMatch(/raderade/);
  });
});

describe('ownerNote', () => {
  it('is silent when the vehicle is on the chosen customer', () => {
    expect(ownerNote({ customerId: 'c1' }, 'c1', 'BOOKING')).toBeNull();
  });

  it('speaks up when it is on somebody else, also for a new customer', () => {
    for (const customerId of ['c2', null]) {
      expect(ownerNote({ customerId: 'c1' }, customerId, 'BOOKING')).toMatch(
        /annan kund/,
      );
    }
  });

  it('says that only a booking gives an ownerless vehicle an owner', () => {
    expect(ownerNote({ customerId: null }, 'c1', 'BOOKING')).toMatch(
      /blir ägare/,
    );
    expect(ownerNote({ customerId: null }, 'c1', 'WORK_ORDER')).toMatch(
      /inte till ägare/,
    );
  });
});
