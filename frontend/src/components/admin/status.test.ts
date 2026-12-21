import { describe, expect, it } from 'vitest';
import {
  BOOKING_REQUEST_STATUSES,
  BOOKING_STATUSES,
  QUOTE_STATUSES,
  WORK_ORDER_STATUSES,
  WORK_RECEIPT_STATUSES,
} from 'shared';
import {
  STATUS_MEANINGS,
  STATUS_PRESENTATION,
  bookingRequestStatus,
  bookingStatus,
  quoteStatus,
  workOrderStatus,
  workReceiptStatus,
  type StatusDescriptor,
} from './status';

/**
 * The fixed status system (§9.2, F1.4.3).
 *
 * The promise is that a mechanic learns the colours once, which only holds if
 * every domain status maps to one of the five meanings and none is left to
 * default. The `Record<Status, …>` types enforce that at compile time; these
 * tests enforce it against the enums as they are actually exported, which is
 * what catches a status added to `shared` and mapped to a string that is not a
 * meaning at all.
 */

/**
 * Each row maps its **own** enum with its own mapper, inside the row.
 *
 * Pairing a `statuses` array with a `map` function and calling them at the test
 * site does not typecheck, and should not: the mappers are deliberately
 * separate functions so a booking status cannot be passed where a work order
 * status is expected, and a union of them has `never` for a parameter. Mapping
 * here keeps that guarantee and still lets one assertion cover every domain.
 */
const DOMAINS: readonly {
  readonly name: string;
  readonly descriptors: readonly StatusDescriptor[];
}[] = [
  { name: 'work order', descriptors: WORK_ORDER_STATUSES.map(workOrderStatus) },
  { name: 'booking', descriptors: BOOKING_STATUSES.map(bookingStatus) },
  {
    name: 'booking request',
    descriptors: BOOKING_REQUEST_STATUSES.map(bookingRequestStatus),
  },
  { name: 'quote', descriptors: QUOTE_STATUSES.map(quoteStatus) },
  {
    name: 'work receipt',
    descriptors: WORK_RECEIPT_STATUSES.map(workReceiptStatus),
  },
];

describe('the fixed status system', () => {
  it.each(DOMAINS)(
    'gives every $name status a Swedish label and a known meaning',
    ({ descriptors }) => {
      expect(descriptors.length).toBeGreaterThan(0);
      for (const descriptor of descriptors) {
        expect(descriptor.label).not.toBe('');
        expect(STATUS_MEANINGS).toContain(descriptor.meaning);
        expect(STATUS_PRESENTATION[descriptor.meaning]).toBeDefined();
      }
    },
  );
});

describe('workReceiptStatus (F14.4.3)', () => {
  it('reads a draft as neutral and a finalised receipt as done', () => {
    // A draft is not a warning: nothing is wrong, it simply has not been handed
    // over yet. A finalised receipt is `done` even though nothing was paid — a
    // receipt records no payment (§1.4).
    expect(workReceiptStatus('DRAFT')).toEqual({
      label: 'Utkast',
      meaning: 'neutral',
    });
    expect(workReceiptStatus('FINALISED')).toEqual({
      label: 'Slutfört',
      meaning: 'done',
    });
  });
});
