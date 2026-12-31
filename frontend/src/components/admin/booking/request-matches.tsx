'use client';

import { useState, type ReactNode } from 'react';
import type { BookingRequest } from 'shared';
import {
  CustomerSearch,
  PickedRecord,
  RecordNote,
  VehicleSearch,
  type PickedCustomer,
  type PickedVehicle,
} from '@/components/admin/booking/record-search';
import { Button } from '@/components/ui/button';
import {
  findCustomerByPhone,
  findVehicleByRegNr,
  isUsableRegNr,
} from '@/lib/admin/record-match';
import { customerNote, ownerNote } from '@/lib/admin/starting-point';
import { useCustomers } from '@/lib/api/customers';
import { useVehicles } from '@/lib/api/vehicles';
import { formatRegNr } from '@/lib/format/reg-nr';

const CANDIDATES = 50;

export interface Match<Row> {
  readonly record: Row | null;
  readonly wasChosen: boolean;
  /** `failed`: whether there is one is not known. */
  readonly state: 'pending' | 'failed' | 'known';
}

function lookupState(query: {
  readonly isError: boolean;
  readonly isPending: boolean;
}): Match<unknown>['state'] {
  return query.isError ? 'failed' : query.isPending ? 'pending' : 'known';
}

/** The customer the booking will be put on, chosen by hand or by number. */
export function useCustomerMatch(
  request: BookingRequest,
  chosen: PickedCustomer | null,
): Match<PickedCustomer> {
  const query = useCustomers({ q: request.phone, limit: CANDIDATES });
  if (chosen !== null) {
    return { record: chosen, wasChosen: true, state: 'known' };
  }
  return {
    record: findCustomerByPhone(query.data?.data ?? [], request.phone),
    wasChosen: false,
    state: lookupState(query),
  };
}

export function useVehicleMatch(
  request: BookingRequest,
  chosen: PickedVehicle | null,
): Match<PickedVehicle> {
  const { regNr } = request;
  const isUsable = isUsableRegNr(regNr);
  const query = useVehicles(
    { q: regNr ?? '', limit: CANDIDATES },
    { enabled: isUsable },
  );
  if (chosen !== null) {
    return { record: chosen, wasChosen: true, state: 'known' };
  }
  return isUsable
    ? {
        record: findVehicleByRegNr(query.data?.data ?? [], regNr),
        wasChosen: false,
        state: lookupState(query),
      }
    : { record: null, wasChosen: false, state: 'known' };
}

function MatchSection({
  id,
  title,
  shown,
  changeLabel,
  search,
}: {
  readonly id: string;
  readonly title: string;
  readonly shown: (action: ReactNode) => ReactNode;
  readonly changeLabel: string;
  readonly search: (onDone: () => void) => ReactNode;
}) {
  const [isSearching, setIsSearching] = useState(false);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="font-heading text-base font-medium">
        {title}
      </h3>
      {shown(
        <Button
          type="button"
          variant={isSearching ? 'ghost' : 'secondary'}
          size="lg"
          className="shrink-0 self-start"
          aria-expanded={isSearching}
          onClick={() => {
            setIsSearching(!isSearching);
          }}
        >
          {isSearching ? 'Avbryt sökningen' : changeLabel}
        </Button>,
      )}
      {isSearching
        ? search(() => {
            setIsSearching(false);
          })
        : null}
    </section>
  );
}

function Explanation({ children }: { readonly children: ReactNode }) {
  return <p className="text-sm">{children}</p>;
}

export function RequestCustomer({
  request,
  match,
  onChoose,
}: {
  readonly request: BookingRequest;
  readonly match: Match<PickedCustomer>;
  readonly onChoose: (customer: PickedCustomer) => void;
}) {
  const { record, state, wasChosen } = match;
  return (
    <MatchSection
      id="request-customer-heading"
      title="Kund"
      changeLabel={record === null ? 'Välj befintlig kund' : 'Välj annan kund'}
      shown={(action) =>
        record === null ? (
          <>
            <Explanation>
              {state === 'pending'
                ? 'Letar efter kunden i registret…'
                : state === 'failed'
                  ? `Registret kunde inte läsas. Finns ${request.phone} redan på en kund används den, annars skapas ${request.customerName}.`
                  : `Ingen kund har numret ${request.phone}. ${request.customerName} läggs till som ny kund.`}
            </Explanation>
            {action}
          </>
        ) : (
          <>
            <PickedRecord
              title={record.name}
              detail={
                wasChosen
                  ? `${record.phone} · vald av dig`
                  : `${record.phone} · samma telefonnummer`
              }
              action={action}
            />
            <RecordNote note={customerNote(record)} />
          </>
        )
      }
      search={(onDone) => (
        <CustomerSearch
          id="request-customer"
          onPick={(customer) => {
            onChoose(customer);
            onDone();
          }}
        />
      )}
    />
  );
}

function vehicleExplanation(
  { regNr }: BookingRequest,
  state: Match<unknown>['state'],
): string {
  if (regNr === null) {
    return 'Inget registreringsnummer angavs. Bokningen skapas utan fordon.';
  }
  // The guard would narrow the text itself away in the other branch.
  const asTyped: string = regNr;
  if (!isUsableRegNr(regNr)) {
    return `"${asTyped}" går inte att läsa som ett registreringsnummer. Bokningen skapas utan fordon.`;
  }
  const plate = formatRegNr(regNr);
  switch (state) {
    case 'pending':
      return 'Letar efter fordonet i registret…';
    case 'failed':
      return `Registret kunde inte läsas. Finns ${plate} redan används det, annars läggs det till.`;
    case 'known':
      return `${plate} finns inte i registret och läggs till som nytt fordon.`;
  }
}

export function RequestVehicle({
  request,
  match,
  customer,
  onChoose,
}: {
  readonly request: BookingRequest;
  readonly match: Match<PickedVehicle>;
  readonly customer: Match<PickedCustomer>;
  readonly onChoose: (vehicle: PickedVehicle) => void;
}) {
  const { record, state, wasChosen } = match;
  const customerId = customer.record?.id ?? null;
  const note =
    record === null || customer.state !== 'known'
      ? null
      : ownerNote(record, customerId, 'BOOKING');
  return (
    <MatchSection
      id="request-vehicle-heading"
      title="Fordon"
      changeLabel={
        record === null ? 'Välj befintligt fordon' : 'Välj annat fordon'
      }
      shown={(action) =>
        record === null ? (
          <>
            <Explanation>{vehicleExplanation(request, state)}</Explanation>
            {action}
          </>
        ) : (
          <>
            <PickedRecord
              title={record.registrationNumberDisplay}
              detail={`${record.make} ${record.model} · ${wasChosen ? 'valt av dig' : 'samma registreringsnummer'}`}
              action={action}
            />
            <RecordNote note={note} />
          </>
        )
      }
      search={(onDone) => (
        <VehicleSearch
          id="request-vehicle"
          customerId={customerId}
          onPick={(vehicle) => {
            onChoose(vehicle);
            onDone();
          }}
        />
      )}
    />
  );
}
