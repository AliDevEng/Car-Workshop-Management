'use client';

import { XIcon } from 'lucide-react';
import { useId, type RefObject } from 'react';
import type { VehicleDetail } from 'shared';
import {
  CustomerSearch,
  type PickedCustomer,
} from '@/components/admin/booking/record-search';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useReturnFocus } from '@/lib/admin/use-return-focus';
import { useUpdateVehicle } from '@/lib/api/vehicles';

/** What the menu, the button and the dialog all call it. */
export function ownerActionLabel({
  customer,
}: Pick<VehicleDetail, 'customer'>): string {
  return customer === null ? 'Koppla ägare' : 'Byt ägare';
}

/**
 * F6.5.3 — reassigning a vehicle's owner, with the warning that its
 * odometer history and everything else hanging off the vehicle stays put
 * (§6.3: a vehicle's owner can change without losing its service history,
 * because history hangs off the vehicle, not the customer).
 */
export function ReassignOwnerDialog({
  vehicle,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  readonly vehicle: VehicleDetail;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Where focus goes when the button that opened this has disappeared. */
  readonly returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const searchId = useId();
  const returnFocus = useReturnFocus(open, returnFocusTo);
  const updateVehicle = useUpdateVehicle(vehicle.id);
  const owner = vehicle.customer;

  async function assign(customer: PickedCustomer | null): Promise<void> {
    // One choice at a time; the second would undo the first.
    if (updateVehicle.isPending) {
      return;
    }
    try {
      await updateVehicle.mutateAsync({ customerId: customer?.id ?? null });
      notifySuccess(
        customer === null
          ? 'Ägaren är borttagen. Fordonets historik ligger kvar.'
          : `${customer.name} är nu ägare. Fordonets historik ligger kvar.`,
      );
      onOpenChange(false);
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{ownerActionLabel(vehicle)}</DialogTitle>
          <DialogDescription>
            Mätarställning och servicehistorik ligger kvar på fordonet. Tidigare
            jobb ligger kvar hos kunden som betalade dem.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <CustomerSearch
            id={searchId}
            onPick={(customer) => {
              void assign(customer);
            }}
          />
          {updateVehicle.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              Sparar …
            </p>
          ) : null}
          {owner === null ? null : (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="justify-start text-sm"
              onClick={() => {
                void assign(null);
              }}
              disabled={updateVehicle.isPending}
            >
              <XIcon aria-hidden="true" />
              <span className="truncate">Ta bort ägare ({owner.name})</span>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
