'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { BookingWithRelations, VehicleSummary } from 'shared';
import { FormError } from '@/components/admin/booking/form-error';
import { NoteField } from '@/components/admin/booking/note-field';
import {
  LinkProblems,
  PickedRecord,
  VehicleSearch,
  type PickedVehicle,
} from '@/components/admin/booking/record-search';
import { FormSheet, LoadingFormSheet } from '@/components/admin/form-sheet';
import { notifySuccess, notifyWarning } from '@/components/admin/notify';
import {
  useOrderCustomer,
  WorkOrderCustomerSection,
} from '@/components/admin/work-order-customer-section';
import { OdometerInput } from '@/components/form/odometer-input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { workOrderHref } from '@/lib/admin/admin-urls';
import {
  useStartingPoint,
  type StartingPoint,
} from '@/lib/admin/use-starting-point';
import {
  firstWorkOrderProblem,
  toCreateWorkOrderInput,
  workOrderProblems,
  workOrderProblemsFromApi,
  type WorkOrderDraft,
  type WorkOrderField,
  type WorkOrderProblems,
} from '@/lib/admin/work-order-form';
import { ApiError } from '@/lib/api';
import { readFieldErrors } from '@/lib/api/field-errors';
import { useUserRoster } from '@/lib/api/users';
import { useCreateWorkOrder } from '@/lib/api/work-orders';

const ID_PREFIX = 'new-order';
const TITLE = 'Ny arbetsorder';
const DESCRIPTION = 'Fordon, kund och vad som ska göras räcker.';
const UNASSIGNED = 'UNASSIGNED';

function focusField(field: WorkOrderField): void {
  document.getElementById(`${ID_PREFIX}-${field}`)?.focus();
}

function FieldProblem({
  id,
  problem,
}: {
  readonly id: string;
  readonly problem: string | undefined;
}) {
  return problem === undefined ? null : (
    <p id={id} role="alert" className="text-sm text-destructive">
      {problem}
    </p>
  );
}

function MechanicField({
  value,
  onChange,
}: {
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
}) {
  const roster = useUserRoster();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={`${ID_PREFIX}-mechanic`} className="text-sm font-medium">
        Mekaniker
      </span>
      <Select
        value={value ?? UNASSIGNED}
        onValueChange={(next) => {
          onChange(next === UNASSIGNED ? null : next);
        }}
      >
        <SelectTrigger
          className="w-full"
          aria-labelledby={`${ID_PREFIX}-mechanic`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNASSIGNED}>Ej tilldelad</SelectItem>
          {roster.data?.data.map((user) => (
            <SelectItem key={user.id} value={user.id}>
              {user.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type WorkDraft = Omit<WorkOrderDraft, 'vehicleId' | 'customerId' | 'bookingId'>;

/**
 * The one form that creates a work order (F13.8.3): what is to be done, below
 * the records it is for. How those are chosen is up to whoever opened it.
 */
function WorkOrderForm({
  title,
  description,
  submitLabel,
  records,
  initialMechanicId,
  areRecordsEdited,
  initialFocusId,
  onClose,
  onCreated,
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly submitLabel: string;
  readonly records: Pick<
    WorkOrderDraft,
    'vehicleId' | 'customerId' | 'bookingId'
  >;
  readonly initialMechanicId: string | null;
  readonly areRecordsEdited: boolean;
  readonly initialFocusId?: string;
  readonly onClose: () => void;
  readonly onCreated: (workOrderId: string) => void;
  readonly children: (problems: WorkOrderProblems) => ReactNode;
}) {
  const createWorkOrder = useCreateWorkOrder();
  const [work, setWork] = useState<WorkDraft>({
    description: '',
    odometerKmIn: null,
    isOdometerUnreadable: false,
    assignedUserId: initialMechanicId,
    note: '',
  });
  const [isEdited, setIsEdited] = useState(false);
  // Nothing is called wrong before somebody has tried to save it.
  const [wasSubmitted, setWasSubmitted] = useState(false);

  const draft: WorkOrderDraft = { ...work, ...records };
  const found = workOrderProblems(draft);
  // What the server said is about what was sent, and any edit makes it old.
  const [refused, setRefused] = useState<{
    readonly draft: string;
    readonly problems: WorkOrderProblems;
  } | null>(null);
  const problems: WorkOrderProblems = !wasSubmitted
    ? {}
    : refused?.draft === JSON.stringify(draft)
      ? { ...refused.problems, ...found }
      : found;
  // Until the order it leads to is on screen: a second press in between would
  // create a second order.
  const isPending = createWorkOrder.isPending || createWorkOrder.isSuccess;

  function edit(change: Partial<WorkDraft>): void {
    setWork((previous) => ({ ...previous, ...change }));
    setIsEdited(true);
  }

  function submit(): void {
    setWasSubmitted(true);
    const first = firstWorkOrderProblem(found);
    if (first !== null) {
      focusField(first);
      return;
    }
    createWorkOrder.mutate(toCreateWorkOrderInput(draft), {
      onSuccess: ({ workOrder, warnings }) => {
        notifySuccess('Arbetsordern är skapad.');
        for (const warning of warnings) {
          notifyWarning(warning);
        }
        onCreated(workOrder.id);
      },
      onError: (error) => {
        const fromApi =
          error instanceof ApiError
            ? workOrderProblemsFromApi(readFieldErrors(error.details))
            : {};
        setRefused({ draft: JSON.stringify(draft), problems: fromApi });
        const field = firstWorkOrderProblem(fromApi);
        if (field !== null) {
          focusField(field);
        }
      },
    });
  }

  return (
    <FormSheet
      title={title}
      description={description}
      isDirty={(isEdited || areRecordsEdited) && !createWorkOrder.isSuccess}
      isPending={isPending}
      {...(initialFocusId === undefined ? {} : { initialFocusId })}
      onClose={onClose}
      footer={(requestClose) => (
        <>
          <FormError error={createWorkOrder.error} />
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
            isPending={isPending}
            onClick={submit}
          >
            {submitLabel}
          </Button>
        </>
      )}
    >
      {children(problems)}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${ID_PREFIX}-description`}
          className="text-sm font-medium"
        >
          Beskrivning
        </label>
        <Textarea
          id={`${ID_PREFIX}-description`}
          value={work.description}
          placeholder="Vad ska göras?"
          aria-invalid={problems.description === undefined ? undefined : true}
          aria-describedby={
            problems.description === undefined
              ? undefined
              : `${ID_PREFIX}-description-problem`
          }
          onChange={(event) => {
            edit({ description: event.currentTarget.value });
          }}
        />
        <FieldProblem
          id={`${ID_PREFIX}-description-problem`}
          problem={problems.description}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${ID_PREFIX}-odometer`}
            className="text-sm font-medium"
          >
            Mätarställning in{' '}
            <span className="font-normal text-muted-foreground">
              (valfritt)
            </span>
          </label>
          {/* It explains what is wrong with what is typed by itself. */}
          <OdometerInput
            id={`${ID_PREFIX}-odometer`}
            value={work.odometerKmIn}
            aria-invalid={problems.odometer === undefined ? undefined : true}
            onChange={(odometerKmIn) => {
              edit({ odometerKmIn, isOdometerUnreadable: false });
            }}
            onUnreadable={() => {
              edit({ isOdometerUnreadable: true });
            }}
            optional
          />
        </div>
        <MechanicField
          value={work.assignedUserId}
          onChange={(assignedUserId) => {
            edit({ assignedUserId });
          }}
        />
      </div>

      <NoteField
        id={`${ID_PREFIX}-note`}
        value={work.note}
        problem={problems.note}
        onChange={(note) => {
          edit({ note });
        }}
      />
    </FormSheet>
  );
}

/** Starts the work a booking is about. Its customer and vehicle are given. */
export function BookedWorkOrderSheet({
  booking,
  vehicle,
  onClose,
}: {
  readonly booking: BookingWithRelations;
  readonly vehicle: VehicleSummary;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  return (
    <WorkOrderForm
      title="Starta arbete"
      description={`Skapar en arbetsorder från bokningen för ${booking.customer.name}.`}
      submitLabel="Starta arbete"
      records={{
        vehicleId: vehicle.id,
        customerId: booking.customerId,
        bookingId: booking.id,
      }}
      initialMechanicId={booking.assignedUserId}
      areRecordsEdited={false}
      initialFocusId={`${ID_PREFIX}-description`}
      onClose={onClose}
      onCreated={(id) => {
        router.push(workOrderHref(id));
      }}
    >
      {() => (
        <PickedRecord
          title={`${vehicle.registrationNumberDisplay} · ${vehicle.make} ${vehicle.model}`}
          detail={booking.customer.name}
        />
      )}
    </WorkOrderForm>
  );
}

function FreeWorkOrderForm({
  start,
  onClose,
}: {
  readonly start: StartingPoint;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [vehicle, setVehicle] = useState<PickedVehicle | null>(start.vehicle);
  const order = useOrderCustomer(vehicle, start.customer);
  const [isEdited, setIsEdited] = useState(false);
  const vehicleFieldId = `${ID_PREFIX}-vehicle`;

  function pickVehicle(next: PickedVehicle | null): void {
    setVehicle(next);
    setIsEdited(true);
  }

  return (
    <WorkOrderForm
      title={TITLE}
      description={DESCRIPTION}
      submitLabel="Skapa arbetsorder"
      records={{
        vehicleId: vehicle?.id ?? null,
        customerId: order.customer?.id ?? null,
        bookingId: null,
      }}
      initialMechanicId={null}
      areRecordsEdited={isEdited}
      {...(start.vehicle === null ? { initialFocusId: vehicleFieldId } : {})}
      onClose={onClose}
      onCreated={(id) => {
        // Not `push`: Back would show this form again, filled in and ready to
        // create the same order once more.
        router.replace(workOrderHref(id));
      }}
    >
      {(problems) => (
        <>
          <LinkProblems problems={start.problems} />
          <section
            aria-labelledby={`${ID_PREFIX}-vehicle-heading`}
            className="flex flex-col gap-3"
          >
            <h3
              id={`${ID_PREFIX}-vehicle-heading`}
              className="font-heading text-base font-medium"
            >
              Fordon
            </h3>
            {vehicle === null ? (
              <VehicleSearch
                id={vehicleFieldId}
                problem={problems.vehicle ?? null}
                customerId={order.customer?.id ?? null}
                onPick={pickVehicle}
              />
            ) : (
              <PickedRecord
                title={vehicle.registrationNumberDisplay}
                detail={`${vehicle.make} ${vehicle.model}`}
                action={
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    onClick={() => {
                      pickVehicle(null);
                    }}
                  >
                    Byt fordon
                  </Button>
                }
              />
            )}
          </section>
          <WorkOrderCustomerSection
            idPrefix={ID_PREFIX}
            vehicle={vehicle}
            order={order}
            problem={problems.customer ?? null}
            onEdit={() => {
              setIsEdited(true);
            }}
          />
        </>
      )}
    </WorkOrderForm>
  );
}

/**
 * A new work order, from the list or from a customer or a vehicle, whose id is
 * then in the address. The records are read from the server, never taken from
 * the link.
 */
export function NewWorkOrderSheet({
  customerId,
  vehicleId,
  onClose,
}: {
  readonly customerId: string | undefined;
  readonly vehicleId: string | undefined;
  readonly onClose: () => void;
}) {
  const start = useStartingPoint({ customerId, vehicleId });
  return start === null ? (
    <LoadingFormSheet
      title={TITLE}
      description={DESCRIPTION}
      onClose={onClose}
    />
  ) : (
    <FreeWorkOrderForm start={start} onClose={onClose} />
  );
}
