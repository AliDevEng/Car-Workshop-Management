'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import type { BookingWithRelations } from 'shared';
import {
  CustomerSection,
  EMPTY_CUSTOMER,
  type CustomerDraft,
} from '@/components/admin/booking/customer-section';
import { FormError } from '@/components/admin/booking/form-error';
import { NoteField } from '@/components/admin/booking/note-field';
import type {
  PickedCustomer,
  PickedVehicle,
} from '@/components/admin/booking/record-search';
import { SlotFields } from '@/components/admin/booking/slot-fields';
import { SlotSummary } from '@/components/admin/booking/slot-summary';
import { TextField } from '@/components/admin/booking/text-field';
import {
  EMPTY_VEHICLE,
  VehicleSection,
  type VehicleDraft,
} from '@/components/admin/booking/vehicle-section';
import { FormSheet } from '@/components/admin/form-sheet';
import { notifySuccess } from '@/components/admin/notify';
import { DetailSkeleton } from '@/components/admin/states';
import { resolveVehicleMakeModel } from '@/components/admin/vehicle-model-picker';
import { Button } from '@/components/ui/button';
import {
  bookingProblems,
  firstProblem,
  problemsFromApi,
  toCreateBookingInput,
  type BookingDraft,
  type BookingField,
  type BookingProblems,
} from '@/lib/admin/booking-form';
import { useNow } from '@/lib/admin/use-now';
import { useSlotDraft } from '@/lib/admin/use-slot-draft';
import { ApiError } from '@/lib/api';
import { useCreateBooking } from '@/lib/api/bookings';
import { useCustomer } from '@/lib/api/customers';
import { readFieldErrors } from '@/lib/api/field-errors';
import { useVehicle } from '@/lib/api/vehicles';
import { formatDate, formatTime } from '@/lib/format/date';

const ID_PREFIX = 'new-booking';
const TITLE = 'Ny bokning';
const DESCRIPTION = 'Kund och tid räcker. Fordonet kan läggas till senare.';

function focusField(field: BookingField): void {
  document.getElementById(`${ID_PREFIX}-${field}`)?.focus();
}

function NewBookingForm({
  initialDate,
  initialMechanicId,
  initialCustomer,
  initialVehicle,
  contextIsMissing,
  onClose,
  onSaved,
}: {
  readonly initialDate: string;
  readonly initialMechanicId: string | undefined;
  readonly initialCustomer: PickedCustomer | null;
  readonly initialVehicle: PickedVehicle | null;
  /** The link named a record that could not be read. */
  readonly contextIsMissing: boolean;
  readonly onClose: () => void;
  readonly onSaved: (booking: BookingWithRelations) => void;
}) {
  const now = useNow();
  const createBooking = useCreateBooking();
  const [customer, setCustomer] = useState<CustomerDraft>(
    initialCustomer === null
      ? EMPTY_CUSTOMER
      : { ...EMPTY_CUSTOMER, mode: 'EXISTING', picked: initialCustomer },
  );
  const [vehicle, setVehicle] = useState<VehicleDraft>(
    initialVehicle === null
      ? EMPTY_VEHICLE
      : { ...EMPTY_VEHICLE, mode: 'EXISTING', picked: initialVehicle },
  );
  const {
    slot,
    change: changeSlot,
    isTouched: isSlotTouched,
  } = useSlotDraft({ date: initialDate, assignedUserId: initialMechanicId });
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [showsMore, setShowsMore] = useState(false);
  const [isEdited, setIsEdited] = useState(false);
  // Nothing is called wrong before somebody has tried to save it.
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const [refused, setRefused] = useState<BookingProblems>({});

  const draft: BookingDraft = {
    customer:
      customer.mode === 'NEW'
        ? { mode: 'NEW', name: customer.name, phone: customer.phone }
        : { mode: 'EXISTING', customerId: customer.picked?.id ?? null },
    slot,
    vehicle:
      vehicle.mode === 'NONE'
        ? { mode: 'NONE' }
        : vehicle.mode === 'EXISTING'
          ? { mode: 'EXISTING', vehicleId: vehicle.picked?.id ?? null }
          : {
              mode: 'NEW',
              registrationNumber: vehicle.registrationNumber,
              modelYear: vehicle.modelYear,
              ...resolveVehicleMakeModel(vehicle.makeModel),
            },
    email,
    note,
  };
  const found = bookingProblems(draft, now);
  const problems: BookingProblems = wasSubmitted
    ? { ...refused, ...found }
    : isSlotTouched && found.date !== undefined
      ? { date: found.date }
      : {};

  /** Wraps a setter: a changed form has something to lose, and what the
   * server said was about the old one. */
  function edit<Value>(set: (value: Value) => void): (value: Value) => void {
    return (value) => {
      set(value);
      setIsEdited(true);
      setRefused({});
    };
  }

  function submit(): void {
    setWasSubmitted(true);
    const first = firstProblem(found);
    if (first !== null) {
      focusField(first);
      return;
    }
    createBooking.mutate(toCreateBookingInput(draft), {
      onSuccess: (booking) => {
        notifySuccess(
          `Bokningen är skapad: ${formatDate(booking.startsAt)} kl ${formatTime(booking.startsAt)}.`,
        );
        onSaved(booking);
      },
      onError: (error) => {
        const fromApi =
          error instanceof ApiError
            ? problemsFromApi(readFieldErrors(error.details))
            : {};
        setRefused(fromApi);
        const field = firstProblem(fromApi);
        if (field !== null) {
          focusField(field);
        }
      },
    });
  }

  return (
    <FormSheet
      title={TITLE}
      description={DESCRIPTION}
      isDirty={isEdited}
      {...(initialCustomer === null
        ? { initialFocusId: `${ID_PREFIX}-name` }
        : {})}
      isPending={createBooking.isPending}
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <FormError error={createBooking.error} />
          <Button
            size="lg"
            type="button"
            variant="secondary"
            onClick={requestClose}
          >
            Avbryt
          </Button>
          <Button
            size="lg"
            type="button"
            isPending={createBooking.isPending}
            onClick={submit}
          >
            Skapa bokning
          </Button>
        </>
      )}
    >
      {contextIsMissing ? (
        <p role="alert" className="text-sm text-destructive">
          Uppgifterna från sidan du kom ifrån kunde inte hämtas. Sök fram kunden
          här i stället.
        </p>
      ) : null}

      <CustomerSection
        idPrefix={ID_PREFIX}
        draft={customer}
        problems={problems}
        onChange={edit(setCustomer)}
      />

      <section
        aria-labelledby={`${ID_PREFIX}-slot-heading`}
        className="flex flex-col gap-3"
      >
        <h3
          id={`${ID_PREFIX}-slot-heading`}
          className="font-heading text-base font-medium"
        >
          Tid
        </h3>
        <SlotFields
          idPrefix={ID_PREFIX}
          slot={slot}
          problem={problems.date ?? null}
          onChange={edit(changeSlot)}
        />
        <SlotSummary
          slot={slot}
          onPickStart={(startTime) => {
            edit(changeSlot)({ startTime });
          }}
        />
      </section>

      <VehicleSection
        idPrefix={ID_PREFIX}
        draft={vehicle}
        problems={problems}
        customerId={
          customer.mode === 'EXISTING' ? (customer.picked?.id ?? null) : null
        }
        onChange={edit(setVehicle)}
      />

      {showsMore ? (
        <section aria-label="Fler uppgifter" className="flex flex-col gap-3">
          {customer.mode === 'NEW' ? (
            <TextField
              id={`${ID_PREFIX}-email`}
              label="E-post"
              isOptional
              type="email"
              inputMode="email"
              autoComplete="off"
              value={email}
              problem={problems.email}
              onValueChange={edit(setEmail)}
            />
          ) : null}
          <NoteField
            id={`${ID_PREFIX}-note`}
            value={note}
            placeholder="Vad ringde kunden om? Syns bara internt."
            onChange={edit(setNote)}
          />
        </section>
      ) : (
        <Button
          size="lg"
          type="button"
          variant="ghost"
          className="self-start"
          onClick={() => {
            setShowsMore(true);
          }}
        >
          <ChevronDownIcon aria-hidden="true" />
          {customer.mode === 'NEW'
            ? 'Lägg till e-post och anteckning'
            : 'Lägg till anteckning'}
        </Button>
      )}
    </FormSheet>
  );
}

/**
 * A booking taken over the telephone (F13.6.3): who, when, and then the rest
 * for the caller who has it. Opened from a customer or a vehicle it starts with
 * that record chosen.
 */
export function NewBookingSheet({
  customerId = null,
  vehicleId = null,
  ...form
}: {
  readonly customerId?: string | null | undefined;
  readonly vehicleId?: string | null | undefined;
  readonly initialDate: string;
  readonly initialMechanicId: string | undefined;
  readonly onClose: () => void;
  readonly onSaved: (booking: BookingWithRelations) => void;
}) {
  const customerQuery = useCustomer(customerId);
  const vehicleQuery = useVehicle(vehicleId);

  // Disabled queries never load, so only what was asked for is waited for.
  if (customerQuery.isLoading || vehicleQuery.isLoading) {
    return (
      <FormSheet
        title={TITLE}
        description={DESCRIPTION}
        isDirty={false}
        onClose={form.onClose}
        footer={(requestClose) => (
          <Button
            size="lg"
            type="button"
            variant="secondary"
            onClick={requestClose}
          >
            Avbryt
          </Button>
        )}
      >
        <DetailSkeleton />
      </FormSheet>
    );
  }
  return (
    <NewBookingForm
      {...form}
      initialCustomer={customerQuery.data ?? null}
      initialVehicle={vehicleQuery.data ?? null}
      contextIsMissing={customerQuery.isError || vehicleQuery.isError}
    />
  );
}
