import {
  isNormalisedRegNr,
  normalisePhone,
  normaliseRegNr,
  type CustomerListItem,
  type Vehicle,
} from 'shared';

/**
 * Which record the server will reuse, worked out from a search answer
 * (F13.6.2). The search is fuzzy and the server is not: naming the first hit
 * would promise the booking to a customer who merely has some of the digits.
 */

/** As `resolveBookingCustomer`: the oldest active one with exactly the number. */
export function findCustomerByPhone(
  candidates: readonly CustomerListItem[],
  phone: string,
): CustomerListItem | null {
  const wanted = normalisePhone(phone);
  if (wanted === '') {
    return null;
  }
  const matches = candidates.filter(
    (customer) => customer.isActive && customer.phoneNormalised === wanted,
  );
  // Ids are time-ordered, so the smallest is the oldest.
  return matches.toSorted((a, b) => (a.id < b.id ? -1 : 1))[0] ?? null;
}

export function findVehicleByRegNr<
  Candidate extends Pick<Vehicle, 'registrationNumber'>,
>(candidates: readonly Candidate[], regNr: string): Candidate | null {
  const wanted = normaliseRegNr(regNr);
  return (
    candidates.find((vehicle) => vehicle.registrationNumber === wanted) ?? null
  );
}

/** Whether the server will read this as a plate, or book without a vehicle. */
export function isUsableRegNr(regNr: string | null): regNr is string {
  return regNr !== null && isNormalisedRegNr(normaliseRegNr(regNr));
}
