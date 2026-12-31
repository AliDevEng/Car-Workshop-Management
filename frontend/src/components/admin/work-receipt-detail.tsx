'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import {
  ore,
  type WorkReceiptDetail,
  type WorkReceiptLine,
  type WorkReceiptListItem,
} from 'shared';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DocumentPreview } from '@/components/admin/document-preview';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { PageHeader } from '@/components/admin/page-header';
import { workReceiptStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { DetailSkeleton, ErrorState } from '@/components/admin/states';
import { WorkOrderTotalsPanel } from '@/components/admin/work-order-totals-panel';
import { DatePicker } from '@/components/form/date-picker';
import { OdometerInput } from '@/components/form/odometer-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { workOrderHref } from '@/lib/admin/admin-urls';
import { ApiError } from '@/lib/api';
import {
  useCorrectWorkReceipt,
  useFinaliseWorkReceipt,
  useUpdateWorkReceipt,
  useWorkOrderWorkReceipts,
  useWorkReceipt,
} from '@/lib/api/work-receipts';
import { formatCurrency } from '@/lib/format/currency';
import { formatDate, formatDateOnly } from '@/lib/format/date';
import { formatOdometer } from '@/lib/format/odometer';
import { formatQuantity } from '@/lib/format/quantity';

/** The fields a `DRAFT` still owns, as this screen edits them. */
interface DraftFields {
  readonly performedOn: string;
  readonly odometerKm: number | null;
  readonly otherInfo: string;
  readonly nextServiceDueKm: number | null;
  readonly nextServiceDueDate: string | null;
}

function draftFieldsOf(receipt: WorkReceiptDetail): DraftFields {
  return {
    performedOn: receipt.performedOn,
    odometerKm: receipt.odometerKm,
    otherInfo: receipt.otherInfo ?? '',
    nextServiceDueKm: receipt.nextServiceDueKm,
    nextServiceDueDate: receipt.nextServiceDueDate,
  };
}

/**
 * The receipt's lines — the snapshot, never the work order's current ones
 * (§4.2). The discount is shown where there is one, because a line reading
 * "695,00" against an à-pris of "895,00" is otherwise an arithmetic error the
 * customer gets to discover.
 */
function LinesCard({ lines }: { readonly lines: readonly WorkReceiptLine[] }) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Utfört arbete</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {lines.map((line: WorkReceiptLine) => (
            <li
              key={line.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sharp border border-border px-3 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="block truncate">{line.description}</span>
                {line.discountOre === 0 ? null : (
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {/* Spelled out since 2026-12-21: the work order's line
                        editor takes prices *including* VAT, and this figure
                        is the one the PDF prints — excluding it. */}
                    Rabatt −{formatCurrency(ore(line.discountOre))} exkl. moms
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {formatQuantity(line.quantity, line.unit)}
                {' · '}
                {formatCurrency(ore(line.totals.grossOre))}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** What a finalised receipt says, read-only. */
function FinalisedFactsCard({
  receipt,
}: {
  readonly receipt: WorkReceiptDetail;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Uppgifter</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <span className="block text-xs text-muted-foreground">
            Utfört datum
          </span>
          {formatDateOnly(receipt.performedOn)}
        </div>
        <div>
          <span className="block text-xs text-muted-foreground">Utfört av</span>
          {receipt.performedBy.name}
        </div>
        <div>
          <span className="block text-xs text-muted-foreground">
            Mätarställning
          </span>
          <span className="tabular-nums">
            {formatOdometer(receipt.odometerKm)}
          </span>
        </div>
        {receipt.finalisedAt === null ? null : (
          <div>
            <span className="block text-xs text-muted-foreground">
              Slutfört
            </span>
            {formatDate(receipt.finalisedAt)}
          </div>
        )}
        {receipt.nextServiceDueKm === null ? null : (
          <div>
            <span className="block text-xs text-muted-foreground">
              Nästa service vid
            </span>
            <span className="tabular-nums">
              {formatOdometer(receipt.nextServiceDueKm)}
            </span>
          </div>
        )}
        {receipt.nextServiceDueDate === null ? null : (
          <div>
            <span className="block text-xs text-muted-foreground">
              Nästa service senast
            </span>
            {formatDateOnly(receipt.nextServiceDueDate)}
          </div>
        )}
        {receipt.otherInfo === null || receipt.otherInfo === '' ? null : (
          <div className="sm:col-span-2">
            <span className="block text-xs text-muted-foreground">
              Övrig info
            </span>
            <span className="whitespace-pre-wrap">{receipt.otherInfo}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * F14 — the arbetskvitto: an editable draft, a finalisation that cannot be
 * undone, and a correction that is a new revision rather than an edit
 * (`PROJECT_SPEC.md` §6.7a).
 */
export function WorkReceiptDetailPage({
  workReceiptId,
}: {
  readonly workReceiptId: string;
}) {
  const router = useRouter();
  const receiptQuery = useWorkReceipt(workReceiptId);
  const updateWorkReceipt = useUpdateWorkReceipt(workReceiptId);
  const finaliseWorkReceipt = useFinaliseWorkReceipt(workReceiptId);
  const correctWorkReceipt = useCorrectWorkReceipt(workReceiptId);

  const [draft, setDraft] = useState<DraftFields | null>(null);
  const [confirmFinalise, setConfirmFinalise] = useState(false);
  const finaliseKeyRef = useRef<string | null>(null);

  const revisionsQuery = useWorkOrderWorkReceipts(
    receiptQuery.data?.workOrderId ?? '',
    { limit: 50 },
  );

  const error =
    receiptQuery.error === null
      ? null
      : receiptQuery.error instanceof ApiError
        ? receiptQuery.error
        : ApiError.invalidResponse('Arbetskvittot kunde inte visas.');

  if (error !== null) {
    return (
      <ErrorState
        message={error.message}
        onRetry={() => {
          void receiptQuery.refetch();
        }}
        {...(error.requestId === undefined
          ? {}
          : { requestId: error.requestId })}
      />
    );
  }

  if (receiptQuery.isPending || receiptQuery.data === undefined) {
    return <DetailSkeleton />;
  }

  const receipt = receiptQuery.data;
  const label = receipt.number ?? `Utkast v${String(receipt.revision)}`;
  const isDraft = receipt.status === 'DRAFT';
  // No forward pointer on the detail contract, so the order's own list answers
  // "has this already been corrected?" — `QuoteDetailPage`'s approach.
  const alreadyCorrected = (revisionsQuery.data?.data ?? []).some(
    (revision: WorkReceiptListItem) =>
      revision.supersedesWorkReceiptId === receipt.id,
  );

  // The server's values until the user touches a field, so a background
  // refetch after a save does not fight an edit in progress.
  const fields = draft ?? draftFieldsOf(receipt);

  function patchDraft(change: Partial<DraftFields>): void {
    // Functional, so two fields changed in one tick cannot overwrite each
    // other with a snapshot from the same render.
    setDraft((current) => ({
      ...(current ?? draftFieldsOf(receipt)),
      ...change,
    }));
  }

  async function handleSave(): Promise<void> {
    if (fields.odometerKm === null) {
      return;
    }
    try {
      await updateWorkReceipt.mutateAsync({
        performedOn: fields.performedOn,
        odometerKm: fields.odometerKm,
        otherInfo: fields.otherInfo === '' ? null : fields.otherInfo,
        nextServiceDueKm: fields.nextServiceDueKm,
        nextServiceDueDate: fields.nextServiceDueDate,
      });
      notifySuccess('Ändringarna är sparade.');
      setDraft(null);
    } catch (caught) {
      notifyError(caught);
    }
  }

  async function handleFinalise(): Promise<void> {
    const key = finaliseKeyRef.current ?? crypto.randomUUID();
    finaliseKeyRef.current = key;
    try {
      await finaliseWorkReceipt.mutateAsync(key);
      notifySuccess('Arbetskvittot är slutfört.');
      finaliseKeyRef.current = null;
      setConfirmFinalise(false);
      setDraft(null);
    } catch (caught) {
      notifyError(caught);
    }
  }

  async function handleCorrect(): Promise<void> {
    try {
      const response = await correctWorkReceipt.mutateAsync({
        odometerKm: receipt.odometerKm,
        performedOn: receipt.performedOn,
        ...(receipt.otherInfo === null ? {} : { otherInfo: receipt.otherInfo }),
        ...(receipt.nextServiceDueKm === null
          ? {}
          : { nextServiceDueKm: receipt.nextServiceDueKm }),
        ...(receipt.nextServiceDueDate === null
          ? {}
          : { nextServiceDueDate: receipt.nextServiceDueDate }),
      });
      notifySuccess('En rättelse är skapad som utkast.');
      router.push(
        `/admin/arbetsordrar/${response.workReceipt.workOrderId}/arbetskvitton/${response.workReceipt.id}`,
      );
    } catch (caught) {
      notifyError(caught);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[
          { label: 'Admin', href: '/admin' },
          { label: 'Arbetsordrar', href: '/admin/arbetsordrar' },
          {
            label: receipt.workOrderNumber ?? 'Arbetsorder',
            href: workOrderHref(receipt.workOrderId, 'dokument'),
          },
          { label },
        ]}
        title={label}
        description={`${receipt.vehicle.registrationNumberDisplay} · ${receipt.customer.name}`}
        actions={<StatusBadge status={workReceiptStatus(receipt.status)} />}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <LinesCard lines={receipt.lines} />

          {isDraft ? (
            <Card className="rounded-soft">
              <CardHeader>
                <CardTitle>Uppgifter</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="work-receipt-performed-on">
                      Utfört datum
                    </FieldLabel>
                    <DatePicker
                      id="work-receipt-performed-on"
                      value={fields.performedOn}
                      onChange={(value) => {
                        if (value !== null) {
                          patchDraft({ performedOn: value });
                        }
                      }}
                      disableFuture
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="work-receipt-odometer">
                      Mätarställning
                    </FieldLabel>
                    <OdometerInput
                      id="work-receipt-odometer"
                      value={fields.odometerKm}
                      onChange={(value) => {
                        patchDraft({ odometerKm: value });
                      }}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="work-receipt-other-info">
                    Övrig info
                  </FieldLabel>
                  <FieldDescription>
                    Skrivs ut på kvittot. Rekommendationer och anmärkningar.
                  </FieldDescription>
                  <Textarea
                    id="work-receipt-other-info"
                    rows={4}
                    value={fields.otherInfo}
                    onChange={(event) => {
                      patchDraft({ otherInfo: event.currentTarget.value });
                    }}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="work-receipt-next-km">
                      Nästa service vid
                    </FieldLabel>
                    <OdometerInput
                      id="work-receipt-next-km"
                      value={fields.nextServiceDueKm}
                      onChange={(value) => {
                        patchDraft({ nextServiceDueKm: value });
                      }}
                      optional
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="work-receipt-next-date">
                      Nästa service senast
                    </FieldLabel>
                    <DatePicker
                      id="work-receipt-next-date"
                      value={fields.nextServiceDueDate}
                      onChange={(value) => {
                        patchDraft({ nextServiceDueDate: value });
                      }}
                      optional
                      disablePast
                    />
                  </Field>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={draft === null || fields.odometerKm === null}
                    isPending={updateWorkReceipt.isPending}
                    onClick={() => void handleSave()}
                  >
                    Spara ändringar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <FinalisedFactsCard receipt={receipt} />
          )}

          {receipt.documentId === null ? null : (
            <Card className="rounded-soft">
              <CardHeader>
                <CardTitle>Dokument</CardTitle>
              </CardHeader>
              <CardContent>
                <DocumentPreview
                  documentId={receipt.documentId}
                  fileName={`Arbetskvitto-${receipt.number ?? receipt.id}.pdf`}
                />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <WorkOrderTotalsPanel
            totals={receipt.totals}
            discountOre={receipt.discountOre}
          />

          <Card className="rounded-soft">
            <CardHeader>
              <CardTitle>Åtgärder</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {isDraft ? (
                <Button
                  type="button"
                  disabled={draft !== null}
                  onClick={() => {
                    setConfirmFinalise(true);
                  }}
                >
                  Slutför arbetskvitto
                </Button>
              ) : null}

              {isDraft && draft !== null ? (
                <p className="text-xs text-muted-foreground">
                  Spara ändringarna innan arbetskvittot slutförs.
                </p>
              ) : null}

              {isDraft || alreadyCorrected ? null : (
                <>
                  <p className="text-xs text-muted-foreground">
                    Ett slutfört arbetskvitto är skrivskyddat. Skapa en rättelse
                    för att ändra det.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    isPending={correctWorkReceipt.isPending}
                    onClick={() => void handleCorrect()}
                  >
                    Skapa rättelse
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmFinalise}
        onOpenChange={setConfirmFinalise}
        title="Slutför arbetskvitto"
        description="Arbetskvittot blir en PDF med ett kvittonummer och kan inte längre ändras. En ändring efter det görs som en rättelse."
        confirmLabel="Slutför arbetskvitto"
        destructive={false}
        isPending={finaliseWorkReceipt.isPending}
        onConfirm={() => void handleFinalise()}
      />
    </div>
  );
}
