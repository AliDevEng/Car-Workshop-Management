/**
 * What a form for something new says about the records it was started from, and
 * about the ones that are chosen in it (F13.8.3). The booking form and the
 * work-order form say the same things.
 *
 * Every note is about something the API accepts. They explain, and leave the
 * decision to whoever is filling in the form.
 */

/** How asking the server for a record in the address went. */
export type LinkedRecord = 'NOT_ASKED' | 'FOUND' | 'UNKNOWN' | 'UNREADABLE';

interface KnownCustomer {
  readonly isActive: boolean;
  readonly anonymisedAt: string | null;
}

/** The person has been erased (§5.5), so nobody can be meant by the record. */
export function isErased({
  anonymisedAt,
}: Pick<KnownCustomer, 'anonymisedAt'>): boolean {
  return anonymisedAt !== null;
}

/** Why the form does not start with what the address asked for. */
export function linkProblems({
  customer,
  vehicle,
  isCustomerErased,
}: {
  readonly customer: LinkedRecord;
  readonly vehicle: LinkedRecord;
  readonly isCustomerErased: boolean;
}): readonly string[] {
  return [
    vehicle === 'UNKNOWN'
      ? 'Fordonet i länken finns inte i registret. Sök fram rätt fordon här.'
      : vehicle === 'UNREADABLE'
        ? 'Fordonet kunde inte hämtas. Sök fram det här i stället.'
        : null,
    customer === 'UNKNOWN'
      ? 'Kunden i länken finns inte i registret. Sök fram rätt kund här.'
      : customer === 'UNREADABLE'
        ? 'Kunden kunde inte hämtas. Sök fram kunden här i stället.'
        : isCustomerErased
          ? 'Kundens personuppgifter är raderade. Välj vilken kund det gäller.'
          : null,
  ].filter((problem) => problem !== null);
}

/** About a chosen customer. Choosing one never changes the register. */
export function customerNote(customer: KnownCustomer): string | null {
  if (isErased(customer)) {
    return 'Kundens personuppgifter är raderade. Kontrollera att det är rätt kund.';
  }
  return customer.isActive
    ? null
    : 'Kunden är inaktiverad. Det går att fortsätta, och kunden förblir inaktiverad.';
}

const OWNER_NOTES = {
  BOOKING: {
    other:
      'Fordonet står på en annan kund i registret. Bokningen ändrar inte ägaren.',
    // `adoptOwnerlessVehicleInTransaction`, for every booking.
    none: 'Fordonet saknar ägare i registret. Kunden blir ägare när bokningen skapas.',
  },
  WORK_ORDER: {
    other:
      'Fordonet står på en annan kund i registret. Arbetsordern läggs på den valda kunden och ändrar inte ägaren.',
    none: 'Fordonet saknar ägare i registret. Arbetsordern läggs på den valda kunden men gör den inte till ägare.',
  },
} as const;

/** About a chosen vehicle that is not registered on the chosen customer. */
export function ownerNote(
  vehicle: { readonly customerId: string | null },
  customerId: string | null,
  target: keyof typeof OWNER_NOTES,
): string | null {
  if (vehicle.customerId === null) {
    return OWNER_NOTES[target].none;
  }
  return vehicle.customerId === customerId ? null : OWNER_NOTES[target].other;
}
