'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  stockholmDate,
  stockholmWallClock,
  type BookingWithRelations,
  type UpdateBookingInput,
} from 'shared';
import {
  DetailsList,
  PhoneLink,
} from '@/components/admin/booking/details-list';
import { FormError } from '@/components/admin/booking/form-error';
import { NoteField } from '@/components/admin/booking/note-field';
import { SlotFields } from '@/components/admin/booking/slot-fields';
import { SlotSummary } from '@/components/admin/booking/slot-summary';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { FormSheet } from '@/components/admin/form-sheet';
import { BookedWorkOrderSheet } from '@/components/admin/new-work-order-sheet';
import { notifySuccess } from '@/components/admin/notify';
import { bookingStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { Button } from '@/components/ui/button';
import { workOrdersHref } from '@/lib/admin/admin-urls';
import {
  bookingTimes,
  bookingVehicleLabel,
  mechanicLabel,
} from '@/lib/admin/booking-label';
import {
  slotInstants,
  slotProblem,
  type SlotDraft,
} from '@/lib/admin/booking-slot';
import { useNow } from '@/lib/admin/use-now';
import { useUpdateBooking } from '@/lib/api/bookings';
import { capitalise, formatWeekdayDate } from '@/lib/format/date';

const LINK = 'text-link underline underline-offset-4';

/** The two ways a booked time ends without the car being worked on. */
const ENDINGS = {
  CANCELLED: {
    title: 'Avboka tiden',
    description: 'Tiden blir ledig igen. Det går inte att ångra.',
    confirmLabel: 'Avboka bokning',
    done: 'Bokningen är avbokad.',
  },
  NO_SHOW: {
    title: 'Markera som utebliven',
    description:
      'Bokningen avslutas som att kunden inte kom. Det går inte att ångra.',
    confirmLabel: 'Markera som uteblev',
    done: 'Bokningen är markerad som uteblev.',
  },
} as const;

function slotOf(booking: BookingWithRelations): SlotDraft {
  const startsAt = new Date(booking.startsAt);
  return {
    date: stockholmDate(startsAt),
    startTime: stockholmWallClock(startsAt).slice(11),
    durationMinutes: Math.round(
      (new Date(booking.endsAt).getTime() - startsAt.getTime()) / 60_000,
    ),
    assignedUserId: booking.assignedUserId,
  };
}

function BookingFacts({ booking }: { readonly booking: BookingWithRelations }) {
  const { customer, vehicle } = booking;
  const isEditable = booking.status === 'SCHEDULED';
  return (
    <DetailsList
      details={[
        {
          label: 'Status',
          value: <StatusBadge status={bookingStatus(booking.status)} />,
        },
        {
          label: 'Kund',
          value: (
            <Link href={`/admin/kunder/${customer.id}`} className={LINK}>
              {customer.name}
            </Link>
          ),
        },
        { label: 'Telefon', value: <PhoneLink phone={customer.phone} /> },
        {
          label: 'Fordon',
          value:
            vehicle === null ? (
              'Fordon saknas'
            ) : (
              <Link href={`/admin/fordon/${vehicle.id}`} className={LINK}>
                {bookingVehicleLabel(booking)}
              </Link>
            ),
        },
        // While they can be changed these stand in their fields instead.
        {
          label: 'Mekaniker',
          value: isEditable ? null : mechanicLabel(booking),
        },
        { label: 'Anteckning', value: isEditable ? null : booking.note },
      ]}
    />
  );
}

/**
 * A booking opened from the calendar (F13.6.1), and the way to move it without
 * dragging: day, time, length and mechanic are all fields here.
 *
 * It keeps the booking it was opened with, so a refetch behind it never
 * changes a form somebody is filling in.
 */
export function BookingSheet({
  booking: current,
  onClose,
  onSaved,
}: {
  readonly booking: BookingWithRelations;
  readonly onClose: () => void;
  readonly onSaved: (booking: BookingWithRelations) => void;
}) {
  const [booking] = useState(current);
  const initial = slotOf(booking);
  const [slot, setSlot] = useState(initial);
  const [note, setNote] = useState(booking.note ?? '');
  const [isStarting, setIsStarting] = useState(false);
  const [ending, setEnding] = useState<keyof typeof ENDINGS | null>(null);
  const now = useNow();
  const updateBooking = useUpdateBooking();

  const isEditable = booking.status === 'SCHEDULED';
  const isMoved =
    slot.date !== initial.date ||
    slot.startTime !== initial.startTime ||
    slot.durationMinutes !== initial.durationMinutes;
  const isReassigned = slot.assignedUserId !== initial.assignedUserId;
  const isNoteChanged = note.trim() !== (booking.note ?? '').trim();
  const isDirty = isMoved || isReassigned || isNoteChanged;
  // A job that has begun can still be given to somebody or annotated.
  const problem = isMoved ? slotProblem(slot, now) : null;

  function save(input: UpdateBookingInput, message: string): void {
    updateBooking.mutate(
      { id: booking.id, input },
      {
        onSuccess: (saved) => {
          notifySuccess(message);
          onSaved(saved);
        },
        onSettled: () => {
          setEnding(null);
        },
      },
    );
  }

  function saveChanges(): void {
    const instants = slotInstants(slot);
    if (problem !== null || instants === null) {
      document.getElementById('booking-detail-date')?.focus();
      return;
    }
    save(
      {
        ...(isMoved
          ? {
              startsAt: instants.startsAt.toISOString(),
              endsAt: instants.endsAt.toISOString(),
            }
          : {}),
        ...(isReassigned ? { assignedUserId: slot.assignedUserId } : {}),
        ...(isNoteChanged
          ? { note: note.trim() === '' ? null : note.trim() }
          : {}),
      },
      isMoved ? 'Bokningen är flyttad.' : 'Bokningen är uppdaterad.',
    );
  }

  return (
    <FormSheet
      title={booking.customer.name}
      description={`${capitalise(formatWeekdayDate(initial.date ?? ''))}, ${bookingTimes(booking)}`}
      isDirty={isDirty}
      isPending={updateBooking.isPending}
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <FormError error={updateBooking.error} />
          <Button
            size="lg"
            type="button"
            variant="secondary"
            onClick={requestClose}
          >
            {isDirty ? 'Avbryt' : 'Stäng'}
          </Button>
          {isEditable ? (
            <Button
              size="lg"
              type="button"
              disabled={!isDirty}
              isPending={updateBooking.isPending}
              onClick={saveChanges}
            >
              Spara ändringar
            </Button>
          ) : null}
        </>
      )}
    >
      <BookingFacts booking={booking} />

      {isEditable ? (
        <>
          <section
            aria-labelledby="booking-detail-slot"
            className="flex flex-col gap-3"
          >
            <h3
              id="booking-detail-slot"
              className="font-heading text-base font-medium"
            >
              Tid och mekaniker
            </h3>
            <SlotFields
              idPrefix="booking-detail"
              slot={slot}
              problem={problem}
              currentMechanic={booking.assignedUser}
              onChange={(change) => {
                setSlot((previous) => ({ ...previous, ...change }));
              }}
            />
            {isMoved || isReassigned ? (
              <SlotSummary
                slot={slot}
                ignoreBookingId={booking.id}
                onPickStart={(startTime) => {
                  setSlot((previous) => ({ ...previous, startTime }));
                }}
              />
            ) : null}
          </section>
          <NoteField id="booking-detail-note" value={note} onChange={setNote} />

          <section
            aria-label="Nästa steg"
            className="flex flex-col gap-2 border-t border-border pt-4"
          >
            <div className="flex flex-wrap gap-2">
              <Button
                size="lg"
                type="button"
                variant="secondary"
                disabled={isDirty || booking.vehicle === null}
                onClick={() => {
                  setIsStarting(true);
                }}
              >
                Starta arbete
              </Button>
              <Button
                size="lg"
                type="button"
                variant="secondary"
                disabled={isDirty}
                onClick={() => {
                  setEnding('NO_SHOW');
                }}
              >
                Markera som uteblev
              </Button>
              <Button
                size="lg"
                type="button"
                variant="destructive"
                disabled={isDirty}
                onClick={() => {
                  setEnding('CANCELLED');
                }}
              >
                Avboka
              </Button>
            </div>
            {isDirty ? (
              <p className="text-sm text-muted-foreground">
                Spara ändringarna först.
              </p>
            ) : booking.vehicle === null ? (
              <p className="text-sm text-muted-foreground">
                En arbetsorder kräver ett fordon, och bokningen saknar ett.
              </p>
            ) : null}
          </section>
        </>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">
            Bara en inbokad tid kan flyttas eller avbokas.
          </p>
          {booking.status === 'IN_PROGRESS' || booking.status === 'DONE' ? (
            <Button size="lg" asChild variant="secondary">
              <Link href={workOrdersHref({ bookingId: booking.id })}>
                Visa arbetsorder
              </Link>
            </Button>
          ) : null}
        </div>
      )}

      {isStarting && booking.vehicle !== null ? (
        <BookedWorkOrderSheet
          booking={booking}
          vehicle={booking.vehicle}
          onClose={() => {
            setIsStarting(false);
          }}
        />
      ) : null}

      {ending === null ? null : (
        <ConfirmDialog
          open
          onOpenChange={() => {
            setEnding(null);
          }}
          title={ENDINGS[ending].title}
          description={`${booking.customer.name}, ${bookingTimes(booking)}. ${ENDINGS[ending].description}`}
          confirmLabel={ENDINGS[ending].confirmLabel}
          cancelLabel="Behåll bokningen"
          isPending={updateBooking.isPending}
          onConfirm={() => {
            save({ status: ending }, ENDINGS[ending].done);
          }}
        />
      )}
    </FormSheet>
  );
}
