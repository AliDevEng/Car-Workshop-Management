'use client';

import {
  CalendarPlusIcon,
  ClipboardPlusIcon,
  ShieldIcon,
  UserRoundIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type RefObject } from 'react';
import {
  CUSTOMER_TYPE_LABELS,
  noteSchema,
  type CustomerDetail,
  type UpdateCustomerInput,
} from 'shared';
import { PhoneLink } from '@/components/admin/booking/details-list';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CustomerContactForm } from '@/components/admin/customer-contact-form';
import { CustomerVehiclesCard } from '@/components/admin/customer-vehicles-card';
import { DetailLayout } from '@/components/admin/detail-layout';
import { InlineField } from '@/components/admin/inline-field';
import { MoreActions } from '@/components/admin/more-actions';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { QueryError } from '@/components/admin/query-error';
import {
  BackLink,
  BELOW_RECORD_HEADER,
  headerButton,
  RecordHeader,
} from '@/components/admin/record-header';
import { NoValue, RecordSummary } from '@/components/admin/record-summary';
import { ReservedSection } from '@/components/admin/reserved-section';
import {
  RetrySaves,
  SaveIndicator,
  SaveStatusProvider,
  useSaveSummary,
} from '@/components/admin/save-status';
import { DetailSkeleton } from '@/components/admin/states';
import { CustomerWorkOrderHistory } from '@/components/admin/work-order-history';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { bookingsHref, workOrdersHref } from '@/lib/admin/admin-urls';
import { isErased } from '@/lib/admin/starting-point';
import { useUnsavedWarning } from '@/lib/admin/use-unsaved-warning';
import { orNull, schemaValidator } from '@/lib/admin/validators';
import {
  useCustomer,
  useSetCustomerActive,
  useUpdateCustomer,
} from '@/lib/api/customers';
import { queryKeys } from '@/lib/api/keys';
import { useRecordWrites } from '@/lib/api/record-writes';
import { formatDate } from '@/lib/format/date';
import { cn } from '@/lib/utils';

const validateNotes = schemaValidator(noteSchema);

export function CustomerDetailPage({
  customerId,
}: {
  readonly customerId: string;
}) {
  const { data, error, refetch } = useCustomer(customerId);

  // A customer already on screen stays there when a later read fails: taking
  // it away would take what somebody is typing with it.
  if (data !== undefined) {
    return (
      <SaveStatusProvider key={customerId}>
        <CustomerWorkspace customer={data} />
      </SaveStatusProvider>
    );
  }
  return error === null ? (
    <DetailSkeleton />
  ) : (
    <QueryError
      error={error}
      fallback="Kunden kunde inte visas."
      onRetry={() => {
        void refetch();
      }}
    />
  );
}

function CustomerWorkspace({
  customer,
}: {
  readonly customer: CustomerDetail;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const updateCustomer = useUpdateCustomer(customer.id);
  const saves = useSaveSummary(
    useRecordWrites(queryKeys.customer(customer.id)) > 0,
  );
  useUnsavedWarning(saves.kind !== 'saved' && saves.kind !== 'saving');

  // A refusal reaches the field, which keeps what was typed and says why.
  async function save(patch: UpdateCustomerInput): Promise<void> {
    await updateCustomer.mutateAsync(patch);
  }

  return (
    <div className={cn('flex flex-col gap-6', BELOW_RECORD_HEADER)}>
      <RecordHeader
        title={customer.name}
        headingRef={headingRef}
        back={<BackLink label="Tillbaka till kunderna" href="/admin/kunder" />}
        saveStatus={<SaveIndicator summary={saves} />}
        badge={customer.isActive ? null : <Badge tone="neutral">Inaktiv</Badge>}
        actions={
          <>
            <RetrySaves summary={saves} />
            <CustomerActions customer={customer} headingRef={headingRef} />
          </>
        }
      />

      {isErased(customer) ? (
        <p
          role="status"
          className="rounded-sharp border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
        >
          Kundens personuppgifter är raderade. Nya jobb kan inte börja härifrån.
        </p>
      ) : (
        <CustomerSummary customer={customer} />
      )}

      <DetailLayout
        asideClassName="lg:top-14"
        main={
          <div className="flex flex-col gap-4">
            <CustomerVehiclesCard customer={customer} />
            <CustomerContactForm customer={customer} save={save} />
            <CustomerWorkOrderHistory customerId={customer.id} />
          </div>
        }
        aside={
          <div className="flex flex-col gap-4">
            <Card className="rounded-soft">
              <CardHeader>
                <CardTitle>Anteckningar</CardTitle>
              </CardHeader>
              <CardContent>
                <InlineField
                  label="Interna anteckningar"
                  multiline
                  undoable
                  validate={validateNotes}
                  value={customer.notes ?? ''}
                  onSave={(value) => save({ notes: orNull(value) })}
                />
              </CardContent>
            </Card>

            {/* Activated in F12.7, once verified against a real erasure.
                The milestone id stays in this comment: it is traceability
                for the team, not copy for a customer-facing screen. */}
            <ReservedSection
              icon={ShieldIcon}
              title="Sekretess (GDPR)"
              message="Export och anonymisering av kunduppgifter är under arbete och öppnas här för administratörer när funktionen är verifierad."
            />

            <Card className="rounded-soft" size="sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xs text-muted-foreground">
                  <UserRoundIcon aria-hidden="true" className="size-4" />
                  Kund sedan
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {formatDate(customer.createdAt)}
              </CardContent>
            </Card>
          </div>
        }
      />
    </div>
  );
}

function CustomerSummary({ customer }: { readonly customer: CustomerDetail }) {
  return (
    <RecordSummary
      label="Översikt"
      items={[
        { label: 'Telefon', value: <PhoneLink phone={customer.phone} /> },
        {
          label: 'E-post',
          value:
            customer.email === null ? (
              <NoValue>Ingen e-post</NoValue>
            ) : (
              <a
                href={`mailto:${customer.email}`}
                className="inline-flex max-w-full items-center text-link underline underline-offset-4"
              >
                <span className="min-w-0 break-all">{customer.email}</span>
              </a>
            ),
        },
        {
          label: 'Adress',
          value: customer.address ?? <NoValue>Ingen adress</NoValue>,
        },
        { label: 'Kundtyp', value: CUSTOMER_TYPE_LABELS[customer.type] },
      ]}
    />
  );
}

/**
 * What can be begun for the customer. An inactive one is reactivated first, so
 * that nobody books somebody the workshop has put aside without noticing.
 *
 * Deactivating hides the customer from the lists and keeps everything. It is
 * not the erasure in §5.5, and says so before it is done.
 */
function CustomerActions({
  customer,
  headingRef,
}: {
  readonly customer: CustomerDetail;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const setActive = useSetCustomerActive(customer.id);
  const canBegin = customer.isActive && !isErased(customer);

  async function toggleActive(): Promise<void> {
    try {
      const { isActive } = await setActive.mutateAsync(!customer.isActive);
      notifySuccess(
        isActive ? 'Kunden är återaktiverad.' : 'Kunden är inaktiverad.',
      );
      setIsConfirming(false);
      if (isActive) {
        // The button that was pressed is gone.
        headingRef.current?.focus();
      }
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <>
      {canBegin ? (
        <>
          <Button asChild size="lg" className={headerButton()}>
            <Link href={bookingsHref({ ny: true, customerId: customer.id })}>
              <CalendarPlusIcon aria-hidden="true" />
              Ny bokning
            </Link>
          </Button>
          <Button
            asChild
            variant="secondary"
            size="lg"
            className={headerButton()}
          >
            <Link href={workOrdersHref({ ny: true, customerId: customer.id })}>
              <ClipboardPlusIcon aria-hidden="true" />
              Ny arbetsorder
            </Link>
          </Button>
        </>
      ) : null}
      {customer.isActive ? (
        <MoreActions
          actions={[
            {
              label: 'Inaktivera kund',
              isDestructive: true,
              onSelect: () => {
                setIsConfirming(true);
              },
            },
          ]}
        />
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="text-sm"
          onClick={() => {
            void toggleActive();
          }}
          isPending={setActive.isPending}
        >
          Återaktivera kund
        </Button>
      )}
      <ConfirmDialog
        open={isConfirming}
        onOpenChange={setIsConfirming}
        title="Inaktivera kund"
        description={`${customer.name} döljs från aktiva listor men behåller alla fordon och all historik. Inga personuppgifter raderas. Kunden kan återaktiveras när som helst.`}
        confirmLabel="Inaktivera kund"
        returnFocusTo={headingRef}
        onConfirm={() => {
          void toggleActive();
        }}
        isPending={setActive.isPending}
      />
    </>
  );
}
