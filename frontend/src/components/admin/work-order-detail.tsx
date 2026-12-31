'use client';

import { LockIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { isWorkOrderLocked, type WorkOrderDetail } from 'shared';
import { DetailLayout } from '@/components/admin/detail-layout';
import { InlineField } from '@/components/admin/inline-field';
import { notifyError } from '@/components/admin/notify';
import { QuoteListCard } from '@/components/admin/quote-list-card';
import {
  SaveIndicator,
  SaveStatusProvider,
  useSaveReports,
  useSaveSummary,
} from '@/components/admin/save-status';
import { ServiceProtocolListCard } from '@/components/admin/service-protocol-list-card';
import { DetailSkeleton, ErrorState } from '@/components/admin/states';
import { useSaveOrderField } from '@/components/admin/use-save-order-field';
import { WorkOrderActivity } from '@/components/admin/work-order-activity';
import {
  WorkOrderConflictDialog,
  type WorkOrderConflictChange,
} from '@/components/admin/work-order-conflict-dialog';
import {
  WorkOrderFacts,
  WorkOrderHeader,
} from '@/components/admin/work-order-header';
import {
  WorkOrderMechanicCard,
  WorkOrderOdometerCard,
} from '@/components/admin/work-order-header-fields';
import { WorkOrderLines } from '@/components/admin/work-order-lines';
import { WorkOrderStatusControl } from '@/components/admin/work-order-status-control';
import { WorkOrderTotalsPanel } from '@/components/admin/work-order-totals-panel';
import { WorkReceiptListCard } from '@/components/admin/work-receipt-list-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WORK_ORDER_TABS, type WorkOrderTab } from '@/lib/admin/admin-urls';
import { useUnsavedWarning } from '@/lib/admin/use-unsaved-warning';
import { useWorkOrderTab } from '@/lib/admin/use-work-order-tab';
import { ApiError } from '@/lib/api';
import { useWorkOrder, useWorkOrderWrites } from '@/lib/api/work-orders';
import { formatDate } from '@/lib/format/date';

const TAB_LABELS: Readonly<Record<WorkOrderTab, string>> = {
  arbete: 'Arbete',
  dokument: 'Dokument',
  historik: 'Historik',
};

/** F9.2 — the mechanic's screen: loads one order and shows its workspace. */
export function WorkOrderDetailPage({
  workOrderId,
}: {
  readonly workOrderId: string;
}) {
  const { data, error, refetch } = useWorkOrder(workOrderId);

  // An order already on screen stays there when a later read fails: taking it
  // away would take what somebody is typing with it.
  if (data !== undefined) {
    return (
      <SaveStatusProvider key={workOrderId}>
        <WorkOrderWorkspace workOrder={data} />
      </SaveStatusProvider>
    );
  }
  if (error === null) {
    return <DetailSkeleton />;
  }
  const known =
    error instanceof ApiError
      ? error
      : ApiError.invalidResponse('Arbetsordern kunde inte visas.');
  return (
    <ErrorState
      message={known.message}
      onRetry={() => {
        void refetch();
      }}
      {...(known.requestId === undefined ? {} : { requestId: known.requestId })}
    />
  );
}

/**
 * Header fields save one at a time, each carrying the `version` on screen
 * (F9.6.1); a `409` opens {@link WorkOrderConflictDialog} rather than silently
 * discarding the edit. Lines are a separate, non-version-checked concern
 * (F9.3), and the totals panel (F9.4) only ever displays `workOrder.totals` as
 * read from the server.
 */
function WorkOrderWorkspace({
  workOrder,
}: {
  readonly workOrder: WorkOrderDetail;
}) {
  const { tab, showTab } = useWorkOrderTab();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [conflict, setConflict] = useState<WorkOrderConflictChange | null>(
    null,
  );
  const { isFetching, refetch } = useWorkOrder(workOrder.id);
  const reports = useSaveReports();
  const saves = useSaveSummary(useWorkOrderWrites(workOrder.id) > 0);
  const saveField = useSaveOrderField(workOrder, setConflict);
  const locked = isWorkOrderLocked(workOrder.status);
  useUnsavedWarning(saves.kind !== 'saved' && saves.kind !== 'saving');

  async function reload(): Promise<void> {
    const { error } = await refetch();
    if (error !== null) {
      notifyError(error);
      return;
    }
    for (const report of reports?.getAll() ?? []) {
      if (report.label === conflict?.label) {
        report.discard();
      }
    }
    setConflict(null);
  }

  return (
    <div className="flex flex-col gap-6">
      <WorkOrderHeader
        workOrder={workOrder}
        headingRef={headingRef}
        saveStatus={
          // The internal note can be saved on a locked order too, so a locked
          // one only says so when there is something to say.
          locked && saves.kind === 'saved' ? null : (
            <SaveIndicator summary={saves} />
          )
        }
        actions={
          <>
            {saves.kind === 'failed' && saves.retries.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="text-sm"
                onClick={() => {
                  for (const retry of saves.retries) {
                    retry();
                  }
                }}
              >
                Försök igen
              </Button>
            ) : null}
            <WorkOrderStatusControl
              workOrder={workOrder}
              onVersionConflict={setConflict}
              returnFocusTo={headingRef}
            />
          </>
        }
      />

      <WorkOrderFacts workOrder={workOrder} />

      {/*
       * One lock banner at the top of the page. It used to be a sentence
       * inside the lines card, while the description and both odometer
       * fields above it stayed editable and went on auto-saving (W4).
       */}
      {locked ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-sharp border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
        >
          <LockIcon aria-hidden="true" className="size-4 shrink-0" />
          {/*
           * States the lock rather than the status — the badge in the header
           * already says "Slutförd" or "Avbruten", and repeating it here
           * would also collide with the success toast the transition raises.
           */}
          {workOrder.status === 'CANCELLED'
            ? 'Arbetsordern är låst. Rader, beskrivning och mätarställning kan inte längre ändras, och en avbruten order kan inte återöppnas.'
            : 'Arbetsordern är låst. Rader, beskrivning och mätarställning kan inte längre ändras — återöppna den under Fler åtgärder om något behöver rättas.'}
        </p>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(next) => {
          showTab(WORK_ORDER_TABS.find((known) => known === next) ?? 'arbete');
        }}
        // What focus scrolls to must not end up behind the header.
        className="gap-4 [&_:is(a,button,input,textarea)]:scroll-mt-32"
      >
        <TabsList className="h-auto! max-sm:w-full">
          {WORK_ORDER_TABS.map((name) => (
            <TabsTrigger key={name} value={name} className="min-h-11 px-4">
              {TAB_LABELS[name]}
            </TabsTrigger>
          ))}
        </TabsList>

        {/*
         * Hidden, never taken away: what is typed here but not saved yet is
         * still here when somebody comes back from another tab. The other two
         * hold nothing of the user's, and are read when they are opened.
         */}
        <TabsContent
          value="arbete"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <DetailLayout
            asideClassName="lg:top-14"
            main={
              <div className="flex flex-col gap-4">
                <Card className="rounded-soft">
                  <CardHeader>
                    <CardTitle>Uppdraget</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <InlineField
                      label="Beskrivning"
                      required
                      undoable
                      disabled={locked}
                      value={workOrder.description}
                      onSave={(description) =>
                        saveField(
                          { description },
                          { label: 'Beskrivning', value: description },
                        )
                      }
                    />
                    {/*
                     * Deliberately still editable on a locked order: an internal
                     * note is the workshop's own record of a finished job, and
                     * the backend does not lock it either.
                     */}
                    <InlineField
                      label="Intern anteckning"
                      multiline
                      undoable
                      value={workOrder.internalNote ?? ''}
                      onSave={(note) =>
                        saveField(
                          { internalNote: note === '' ? null : note },
                          { label: 'Intern anteckning', value: note },
                        )
                      }
                    />
                  </CardContent>
                </Card>

                {/*
                 * The lines come before everything secondary. They are what a
                 * mechanic works in all day, and on a draft they used to start
                 * some 1 400 px down the page (W1).
                 */}
                <Card className="rounded-soft">
                  {/* No `pt-6` here: `Card` already pays its own `py-(--card-spacing)`,
                  so the extra padding stacked into 40 px of empty card above the
                  "Rader" heading. */}
                  <CardContent>
                    <WorkOrderLines workOrder={workOrder} />
                  </CardContent>
                </Card>

                <WorkOrderOdometerCard
                  workOrder={workOrder}
                  isLocked={locked}
                  saveField={saveField}
                />
              </div>
            }
            aside={
              <div className="flex flex-col gap-4">
                <WorkOrderTotalsPanel
                  totals={workOrder.totals}
                  discountOre={workOrder.discountOre}
                />

                <WorkOrderMechanicCard
                  workOrder={workOrder}
                  isLocked={locked}
                  saveField={saveField}
                />

                <Card className="rounded-soft" size="sm">
                  <CardHeader>
                    <CardTitle className="text-xs text-muted-foreground">
                      Skapad i systemet
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm">
                    {formatDate(workOrder.createdAt)}
                  </CardContent>
                </Card>
              </div>
            }
          />
        </TabsContent>
        <TabsContent value="dokument" className="flex flex-col gap-4">
          <QuoteListCard workOrder={workOrder} />
          <WorkReceiptListCard workOrder={workOrder} />
          <ServiceProtocolListCard workOrder={workOrder} />
        </TabsContent>
        <TabsContent value="historik">
          <WorkOrderActivity workOrderId={workOrder.id} />
        </TabsContent>
      </Tabs>

      {conflict === null ? null : (
        <WorkOrderConflictDialog
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setConflict(null);
            }
          }}
          change={conflict}
          isReloading={isFetching}
          onReload={() => {
            void reload();
          }}
        />
      )}
    </div>
  );
}
