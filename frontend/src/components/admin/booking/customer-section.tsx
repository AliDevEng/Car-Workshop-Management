'use client';

import { SearchIcon, UserPlusIcon } from 'lucide-react';
import { phoneInputSchema } from 'shared';
import {
  CustomerSearch,
  PickedRecord,
  RecordNote,
  type PickedCustomer,
} from '@/components/admin/booking/record-search';
import { TextField } from '@/components/admin/booking/text-field';
import { Button } from '@/components/ui/button';
import type { BookingProblems } from '@/lib/admin/booking-form';
import { findCustomerByPhone } from '@/lib/admin/record-match';
import { customerNote } from '@/lib/admin/starting-point';
import { useDebouncedValue } from '@/lib/admin/use-debounced-search';
import { useCustomers } from '@/lib/api/customers';

export interface CustomerDraft {
  readonly mode: 'NEW' | 'EXISTING';
  /** Kept when switching between the two, so nothing typed is lost. */
  readonly name: string;
  readonly phone: string;
  readonly picked: PickedCustomer | null;
}

export const EMPTY_CUSTOMER: CustomerDraft = {
  mode: 'NEW',
  name: '',
  phone: '',
  picked: null,
};

/** The server puts a known number on the customer who has it (§8.2). Saying so
 * before saving is what makes a wrong match possible to notice. */
function PhoneMatch({ phone }: { readonly phone: string }) {
  const [settled] = useDebouncedValue(phone);
  const isWhole = phoneInputSchema.safeParse(settled).success;
  const query = useCustomers({ q: settled, limit: 50 }, { enabled: isWhole });
  if (!isWhole || query.data === undefined || query.isPlaceholderData) {
    return null;
  }
  const match = findCustomerByPhone(query.data.data, settled);
  return match === null ? null : (
    <p role="status" className="text-sm">
      Numret tillhör <strong className="font-medium">{match.name}</strong>.
      Bokningen läggs på den kunden, ingen ny skapas.
    </p>
  );
}

/** Who is calling. Looking somebody up is a shortcut and never a gate. */
export function CustomerSection({
  idPrefix,
  draft,
  onChange,
  problems,
}: {
  readonly idPrefix: string;
  readonly draft: CustomerDraft;
  readonly onChange: (draft: CustomerDraft) => void;
  readonly problems: BookingProblems;
}) {
  const isNew = draft.mode === 'NEW';

  return (
    <section
      aria-labelledby={`${idPrefix}-customer-heading`}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={`${idPrefix}-customer-heading`}
          className="font-heading text-base font-medium"
        >
          Kund
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => {
            onChange({ ...draft, mode: isNew ? 'EXISTING' : 'NEW' });
          }}
        >
          {isNew ? (
            <SearchIcon aria-hidden="true" />
          ) : (
            <UserPlusIcon aria-hidden="true" />
          )}
          {isNew ? 'Sök befintlig kund' : 'Skriv in en ny kund'}
        </Button>
      </div>

      {isNew ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={`${idPrefix}-name`}
              label="Namn"
              value={draft.name}
              autoComplete="off"
              problem={problems.name}
              onValueChange={(name) => {
                onChange({ ...draft, name });
              }}
            />
            <TextField
              id={`${idPrefix}-phone`}
              label="Telefon"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={draft.phone}
              problem={problems.phone}
              onValueChange={(phone) => {
                onChange({ ...draft, phone });
              }}
            />
          </div>
          <PhoneMatch phone={draft.phone} />
        </>
      ) : draft.picked === null ? (
        <CustomerSearch
          id={`${idPrefix}-customer`}
          problem={problems.customer ?? null}
          onPick={(picked) => {
            onChange({ ...draft, picked });
          }}
        />
      ) : (
        <>
          <PickedRecord
            title={draft.picked.name}
            detail={draft.picked.phone}
            action={
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => {
                  onChange({ ...draft, picked: null });
                }}
              >
                Byt kund
              </Button>
            }
          />
          <RecordNote note={customerNote(draft.picked)} />
        </>
      )}
    </section>
  );
}
