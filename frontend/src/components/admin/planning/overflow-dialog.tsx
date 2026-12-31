'use client';

import type { BookingWithRelations } from 'shared';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useReturnFocus } from '@/lib/admin/use-return-focus';
import { BookingRow } from './booking-row';

export interface OverflowList {
  readonly title: string;
  readonly bookings: readonly BookingWithRelations[];
}

/** Everything at the same time, including what was drawn beside the button. */
export function OverflowDialog({
  list,
  onClose,
  onOpen,
}: {
  readonly list: OverflowList;
  readonly onClose: () => void;
  readonly onOpen: (booking: BookingWithRelations) => void;
}) {
  const returnFocus = useReturnFocus(true);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle className="pr-10">{list.title}</DialogTitle>
          <DialogDescription>
            {list.bookings.length} bokningar vid samma tid.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="flex flex-col gap-2">
            {list.bookings.map((booking) => (
              <li key={booking.id}>
                <BookingRow booking={booking} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
