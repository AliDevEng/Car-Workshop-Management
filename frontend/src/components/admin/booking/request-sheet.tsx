'use client';

import { ArrowLeftIcon } from 'lucide-react';
import { useState } from 'react';
import {
  REQUESTED_TIME_OF_DAY_LABELS,
  isActionableBookingRequest,
  rejectBookingRequestInputSchema,
  stockholmDate,
  type BookingRequest,
  type BookingWithRelations,
} from 'shared';
import {
  DetailsList,
  PhoneLink,
} from '@/components/admin/booking/details-list';
import { FormError } from '@/components/admin/booking/form-error';
import { NoteField } from '@/components/admin/booking/note-field';
import type {
  PickedCustomer,
  PickedVehicle,
} from '@/components/admin/booking/record-search';
import {
  RequestCustomer,
  RequestVehicle,
  useCustomerMatch,
  useVehicleMatch,
} from '@/components/admin/booking/request-matches';
import { SlotFields } from '@/components/admin/booking/slot-fields';
import { SlotSummary } from '@/components/admin/booking/slot-summary';
import { FormSheet } from '@/components/admin/form-sheet';
import { notifySuccess } from '@/components/admin/notify';
import { QueryError } from '@/components/admin/query-error';
import { DetailSkeleton } from '@/components/admin/states';
import { bookingRequestStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { slotInstants, slotProblem } from '@/lib/admin/booking-slot';
import { useNow } from '@/lib/admin/use-now';
import { useSlotDraft } from '@/lib/admin/use-slot-draft';
import {
  useBookingRequest,
  useConfirmBookingRequest,
  useRejectBookingRequest,
} from '@/lib/api/bookings';
import {
  formatDate,
  formatDateOnly,
  formatDateTime,
  formatTime,
} from '@/lib/format/date';
import { formatRegNr } from '@/lib/format/reg-nr';
import { getService } from '@/lib/public/services';

type Step = 'review' | 'confirm' | 'reject';

const TITLES: Readonly<Record<Exclude<Step, 'review'>, string>> = {
  confirm: 'Bekräfta bokning',
  reject: 'Avvisa förfrågan',
};

/** `serviceTypeIds` are the public site's slugs, not a database entity. */
function serviceName(id: string): string {
  return getService(id)?.name ?? id;
}

/** What the customer asked for. It stays in view while a time is chosen. */
function wishText({ requestedDate, requestedTimeOfDay }: BookingRequest) {
  const date =
    requestedDate === null ? 'Valfritt datum' : formatDateOnly(requestedDate);
  return requestedTimeOfDay === null
    ? date
    : `${date}, ${REQUESTED_TIME_OF_DAY_LABELS[requestedTimeOfDay].toLowerCase()}`;
}

function CustomerMessage({ message }: { readonly message: string | null }) {
  return message === null ? null : (
    <figure className="rounded-sharp border border-border bg-muted/40 p-3 text-sm">
      <figcaption className="mb-1 text-xs font-medium text-muted-foreground">
        Meddelande från kunden
      </figcaption>
      <p className="break-words whitespace-pre-wrap">{message}</p>
    </figure>
  );
}

function RequestReview({ request }: { readonly request: BookingRequest }) {
  return (
    <>
      {request.status === 'SPAM' ? (
        <p className="rounded-sharp border border-dashed border-oxide/40 bg-oxide/6 px-3 py-2 text-sm text-status-oxide">
          Flaggad som möjlig skräppost av innehållsfiltret. Granska uppgifterna
          innan du bekräftar.
        </p>
      ) : null}
      <DetailsList
        details={[
          {
            label: 'Status',
            value: (
              <StatusBadge status={bookingRequestStatus(request.status)} />
            ),
          },
          { label: 'Telefon', value: <PhoneLink phone={request.phone} /> },
          { label: 'E-post', value: request.email },
          {
            label: 'Regnr',
            value:
              request.regNr === null
                ? 'Ej angivet'
                : formatRegNr(request.regNr),
          },
          { label: 'Önskad tid', value: wishText(request) },
          {
            label: 'Tjänster',
            value:
              request.serviceTypeIds.length === 0
                ? null
                : request.serviceTypeIds.map(serviceName).join(', '),
          },
          {
            label: 'Behandlad',
            value:
              request.handledAt === null
                ? null
                : formatDateTime(request.handledAt),
          },
          { label: 'Anledning', value: request.rejectionReason },
        ]}
      />
      <CustomerMessage message={request.message} />
    </>
  );
}

/**
 * Reading a request and answering it, in one surface (F13.6.2). Going back
 * from an answer keeps what was filled in.
 */
function RequestFlow({
  request,
  onClose,
  onConfirmed,
  onRejected,
}: {
  readonly request: BookingRequest;
  readonly onClose: () => void;
  readonly onConfirmed: (booking: BookingWithRelations) => void;
  readonly onRejected: () => void;
}) {
  const now = useNow();
  const [step, setStep] = useState<Step>('review');
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [vehicle, setVehicle] = useState<PickedVehicle | null>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [wasSubmitted, setWasSubmitted] = useState(false);

  const { requestedDate, requestedTimeOfDay } = request;
  const {
    slot,
    change: changeSlot,
    isTouched: isSlotTouched,
  } = useSlotDraft({
    // A wish that has passed is no suggestion.
    date:
      requestedDate !== null && requestedDate >= stockholmDate(now)
        ? requestedDate
        : null,
    startTime: requestedTimeOfDay === 'AFTERNOON' ? '13:00' : undefined,
  });
  const customerMatch = useCustomerMatch(request, customer);
  const vehicleMatch = useVehicleMatch(request, vehicle);
  const confirmRequest = useConfirmBookingRequest();
  const rejectRequest = useRejectBookingRequest();

  const isPending = confirmRequest.isPending || rejectRequest.isPending;
  const isDirty =
    isSlotTouched ||
    customer !== null ||
    vehicle !== null ||
    note.trim() !== '' ||
    reason.trim() !== '';
  const slotIssue = slotProblem(slot, now);
  const rejection = rejectBookingRequestInputSchema.safeParse({
    reason: reason.trim(),
  });
  const reasonIssue =
    reason.trim() === ''
      ? 'Skriv varför förfrågan avvisas.'
      : rejection.error?.issues[0]?.message;
  const reasonProblem = wasSubmitted ? reasonIssue : undefined;

  function goTo(next: Step): void {
    setStep(next);
    setWasSubmitted(false);
    confirmRequest.reset();
    rejectRequest.reset();
  }

  function confirm(): void {
    setWasSubmitted(true);
    const instants = slotInstants(slot);
    if (slotIssue !== null || instants === null) {
      document.getElementById('request-date')?.focus();
      return;
    }
    confirmRequest.mutate(
      {
        id: request.id,
        input: {
          startsAt: instants.startsAt.toISOString(),
          endsAt: instants.endsAt.toISOString(),
          ...(slot.assignedUserId === null
            ? {}
            : { assignedUserId: slot.assignedUserId }),
          // The records that were shown, so what is saved is what was read.
          ...(customerMatch.record === null
            ? {}
            : { customerId: customerMatch.record.id }),
          ...(vehicleMatch.record === null
            ? {}
            : { vehicleId: vehicleMatch.record.id }),
          ...(note.trim() === '' ? {} : { note: note.trim() }),
        },
      },
      {
        onSuccess: (booking) => {
          notifySuccess(
            `Bokningen är bekräftad till ${formatDate(booking.startsAt)} kl ${formatTime(booking.startsAt)}.`,
          );
          onConfirmed(booking);
        },
      },
    );
  }

  function reject(): void {
    setWasSubmitted(true);
    if (!rejection.success || reasonIssue !== undefined) {
      document.getElementById('request-reason')?.focus();
      return;
    }
    rejectRequest.mutate(
      { id: request.id, input: rejection.data },
      {
        onSuccess: () => {
          notifySuccess('Förfrågan är avvisad.');
          onRejected();
        },
      },
    );
  }

  return (
    <FormSheet
      title={step === 'review' ? request.customerName : TITLES[step]}
      description={
        step === 'review'
          ? `Inkommen ${formatDateTime(request.submittedAt)}`
          : `${request.customerName} önskar: ${wishText(request).toLowerCase()}.`
      }
      step={step}
      isDirty={isDirty}
      isPending={isPending}
      onClose={onClose}
      footer={(requestClose) =>
        step === 'review' ? (
          <>
            <Button
              size="lg"
              type="button"
              variant="secondary"
              className="mr-auto"
              onClick={requestClose}
            >
              Stäng
            </Button>
            {isActionableBookingRequest(request.status) ? (
              <>
                <Button
                  size="lg"
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    goTo('reject');
                  }}
                >
                  Avvisa
                </Button>
                <Button
                  size="lg"
                  type="button"
                  onClick={() => {
                    goTo('confirm');
                  }}
                >
                  Bekräfta
                </Button>
              </>
            ) : null}
          </>
        ) : (
          <>
            <FormError error={confirmRequest.error ?? rejectRequest.error} />
            <Button
              size="lg"
              type="button"
              variant="ghost"
              className="mr-auto"
              disabled={isPending}
              onClick={() => {
                goTo('review');
              }}
            >
              <ArrowLeftIcon aria-hidden="true" />
              Tillbaka
            </Button>
            {step === 'confirm' ? (
              <Button
                size="lg"
                type="button"
                isPending={isPending}
                onClick={confirm}
              >
                Bekräfta bokning
              </Button>
            ) : (
              <Button
                size="lg"
                type="button"
                variant="destructive"
                isPending={isPending}
                onClick={reject}
              >
                Avvisa förfrågan
              </Button>
            )}
          </>
        )
      }
    >
      {step === 'review' ? <RequestReview request={request} /> : null}

      {step === 'confirm' ? (
        <>
          <CustomerMessage message={request.message} />
          <RequestCustomer
            request={request}
            match={customerMatch}
            onChoose={setCustomer}
          />
          <RequestVehicle
            request={request}
            match={vehicleMatch}
            customer={customerMatch}
            onChoose={setVehicle}
          />
          <section
            aria-labelledby="request-slot-heading"
            className="flex flex-col gap-3"
          >
            <h3
              id="request-slot-heading"
              className="font-heading text-base font-medium"
            >
              Tid
            </h3>
            <SlotFields
              idPrefix="request"
              slot={slot}
              problem={
                wasSubmitted || (isSlotTouched && slot.date !== null)
                  ? slotIssue
                  : null
              }
              onChange={changeSlot}
            />
            <SlotSummary
              slot={slot}
              onPickStart={(startTime) => {
                changeSlot({ startTime });
              }}
            />
          </section>
          <NoteField id="request-note" value={note} onChange={setNote} />
        </>
      ) : null}

      {step === 'reject' ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="request-reason" className="text-sm font-medium">
            Anledning
          </label>
          <Textarea
            id="request-reason"
            value={reason}
            aria-invalid={reasonProblem === undefined ? undefined : true}
            aria-describedby="request-reason-help"
            placeholder="T.ex. ingen ledig tid inom önskad period"
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          {reasonProblem === undefined ? null : (
            <p role="alert" className="text-sm text-destructive">
              {reasonProblem}
            </p>
          )}
          <p id="request-reason-help" className="text-sm text-muted-foreground">
            Sparas i systemet men skickas inte till kunden. Ring{' '}
            <PhoneLink phone={request.phone} /> om kunden ska få besked.
          </p>
        </div>
      ) : null}
    </FormSheet>
  );
}

/**
 * Read on its own: the page of the inbox it is on need not be the one shown,
 * and somebody may have answered it since.
 */
export function RequestSheet({
  requestId,
  onClose,
  onConfirmed,
  onRejected,
}: {
  readonly requestId: string;
  readonly onClose: () => void;
  readonly onConfirmed: (booking: BookingWithRelations) => void;
  readonly onRejected: () => void;
}) {
  const query = useBookingRequest(requestId);
  if (query.data !== undefined) {
    return (
      <RequestFlow
        request={query.data}
        onClose={onClose}
        onConfirmed={onConfirmed}
        onRejected={onRejected}
      />
    );
  }

  const { error } = query;
  return (
    <FormSheet
      title="Bokningsförfrågan"
      description={
        error === null ? 'Hämtar förfrågan.' : 'Förfrågan kunde inte öppnas.'
      }
      isDirty={false}
      onClose={onClose}
      footer={(requestClose) => (
        <Button
          size="lg"
          type="button"
          variant="secondary"
          onClick={requestClose}
        >
          Stäng
        </Button>
      )}
    >
      {error === null ? (
        <DetailSkeleton />
      ) : (
        <QueryError
          error={error}
          fallback="Förfrågan kunde inte visas."
          className="py-6"
          onRetry={() => {
            void query.refetch();
          }}
        />
      )}
    </FormSheet>
  );
}
