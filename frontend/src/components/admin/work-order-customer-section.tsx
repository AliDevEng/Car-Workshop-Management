'use client';

import { useState } from 'react';
import {
  CustomerSearch,
  PickedRecord,
  RecordNote,
  type PickedCustomer,
  type PickedVehicle,
} from '@/components/admin/booking/record-search';
import { Button } from '@/components/ui/button';
import { customerNote, isErased, ownerNote } from '@/lib/admin/starting-point';
import { useCustomer } from '@/lib/api/customers';

interface OrderCustomer {
  /** Who the order will be put on, or null while nobody is. */
  readonly customer: PickedCustomer | null;
  readonly isLoading: boolean;
  /** Why somebody has to choose, in Swedish. */
  readonly reason: string | null;
  /** The customer to go back to, while another one is looked for. */
  readonly kept: PickedCustomer | null;
  readonly choose: (customer: PickedCustomer) => void;
  readonly startChoosing: () => void;
  readonly stopChoosing: () => void;
}

/**
 * Who a new order is put on (F13.8.3): the customer somebody chose, or else the
 * vehicle's owner, who follows when another vehicle is chosen. A vehicle without
 * an owner gives nobody, and then the customer is asked for.
 */
export function useOrderCustomer(
  vehicle: PickedVehicle | null,
  initial: PickedCustomer | null,
): OrderCustomer {
  const [chosen, setChosen] = useState(
    initial !== null && initial.id === vehicle?.customerId ? null : initial,
  );
  const [isChoosing, setIsChoosing] = useState(false);
  const ownerId = chosen === null ? (vehicle?.customerId ?? null) : null;
  const ownerQuery = useCustomer(ownerId);
  const owner = ownerQuery.data ?? null;

  const isOwnerErased = owner !== null && isErased(owner);
  const known = chosen ?? (isOwnerErased ? null : owner);
  const reason =
    known !== null || vehicle === null
      ? null
      : ownerId === null
        ? 'Fordonet saknar ägare. Välj vilken kund arbetsordern gäller.'
        : isOwnerErased
          ? 'Ägarens personuppgifter är raderade. Välj vilken kund arbetsordern gäller.'
          : 'Fordonets ägare kunde inte hämtas. Sök fram kunden här i stället.';

  return {
    customer: isChoosing ? null : known,
    isLoading: ownerQuery.isLoading,
    reason,
    kept: isChoosing ? known : null,
    choose: (customer) => {
      setChosen(customer);
      setIsChoosing(false);
    },
    startChoosing: () => {
      setIsChoosing(true);
    },
    stopChoosing: () => {
      setIsChoosing(false);
    },
  };
}

export function WorkOrderCustomerSection({
  idPrefix,
  vehicle,
  order,
  problem,
  onEdit,
}: {
  readonly idPrefix: string;
  readonly vehicle: PickedVehicle | null;
  readonly order: OrderCustomer;
  readonly problem: string | null;
  readonly onEdit: () => void;
}) {
  const { customer, kept } = order;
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
        {kept === null ? null : (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={order.stopChoosing}
          >
            Behåll {kept.name}
          </Button>
        )}
      </div>
      {customer !== null ? (
        <>
          <PickedRecord
            title={customer.name}
            detail={customer.phone}
            action={
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={order.startChoosing}
              >
                Byt kund
              </Button>
            }
          />
          <RecordNote note={customerNote(customer)} />
          <RecordNote
            note={
              vehicle === null
                ? null
                : ownerNote(vehicle, customer.id, 'WORK_ORDER')
            }
          />
        </>
      ) : order.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Hämtar fordonets ägare…
        </p>
      ) : vehicle === null && kept === null ? (
        <p className="text-sm text-muted-foreground">
          Fordonets ägare fylls i när fordonet är valt.
        </p>
      ) : (
        <>
          {order.reason === null ? null : (
            <p role="status" className="text-sm">
              {order.reason}
            </p>
          )}
          <CustomerSearch
            id={`${idPrefix}-customer`}
            problem={problem}
            onPick={(picked) => {
              order.choose(picked);
              onEdit();
            }}
          />
          <p className="text-sm text-muted-foreground">
            En ny kund läggs först till under Kunder.
          </p>
        </>
      )}
    </section>
  );
}
