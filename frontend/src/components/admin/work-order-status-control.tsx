'use client';

import { EllipsisIcon } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import {
  workOrderSteps,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from 'shared';
import { CompleteWorkOrderDialog } from '@/components/admin/complete-work-order-dialog';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { isConflictError } from '@/components/admin/conflict';
import {
  notifyError,
  notifySuccess,
  notifyWarning,
} from '@/components/admin/notify';
import { workOrderStatus } from '@/components/admin/status';
import type { WorkOrderConflictChange } from '@/components/admin/work-order-conflict-dialog';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useChangeWorkOrderStatus } from '@/lib/api/work-orders';
import { cn } from '@/lib/utils';

const STATUS_ACTION_LABELS: Readonly<Record<WorkOrderStatus, string>> = {
  DRAFT: 'Sätt som utkast',
  IN_PROGRESS: 'Påbörja arbetet',
  AWAITING_PARTS: 'Vänta på delar',
  READY_FOR_PICKUP: 'Klar för upphämtning',
  COMPLETED: 'Slutför arbetsorder',
  CANCELLED: 'Avbryt arbetsorder',
};

/**
 * The same move means different things depending on where the order is. Work
 * that waited for a part goes on; a finished order is reopened, and calling
 * that "Påbörja arbetet" would invite it (UI_UX_AUDIT W3).
 */
function actionLabel(from: WorkOrderStatus, to: WorkOrderStatus): string {
  if (to === 'IN_PROGRESS') {
    if (from === 'COMPLETED') {
      return 'Återöppna arbetsorder';
    }
    if (from === 'AWAITING_PARTS' || from === 'READY_FOR_PICKUP') {
      return 'Fortsätt arbetet';
    }
  }
  return STATUS_ACTION_LABELS[to];
}

/** The rarer moves. Cancelling is last and apart, and asks first. */
function MoreActions({
  from,
  others,
  canCancel,
  disabled,
  onChoose,
}: {
  readonly from: WorkOrderStatus;
  readonly others: readonly WorkOrderStatus[];
  readonly canCancel: boolean;
  readonly disabled: boolean;
  readonly onChoose: (status: WorkOrderStatus) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Acted on once the menu has closed and given focus back, so that a dialog
  // it opens has somewhere to return focus to.
  const chosen = useRef<WorkOrderStatus | null>(null);

  function choose(status: WorkOrderStatus): void {
    chosen.current = status;
    setIsOpen(false);
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label="Fler åtgärder"
          disabled={disabled}
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Fler åtgärder"
        className="flex w-64 flex-col p-1"
        onCloseAutoFocus={() => {
          const status = chosen.current;
          chosen.current = null;
          if (status !== null) {
            onChoose(status);
          }
        }}
      >
        {others.map((status) => (
          <Button
            key={status}
            type="button"
            variant="ghost"
            size="lg"
            className="justify-start px-3 text-sm"
            onClick={() => {
              choose(status);
            }}
          >
            {actionLabel(from, status)}
          </Button>
        ))}
        {canCancel ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className={cn(
              'justify-start px-3 text-sm text-destructive hover:text-destructive',
              others.length > 0 && 'mt-1 border-t border-border',
            )}
            onClick={() => {
              choose('CANCELLED');
            }}
          >
            {STATUS_ACTION_LABELS.CANCELLED}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * F13.7.2 — the next step as one button, and everything else behind another.
 *
 * Which steps there are is `workOrderSteps` in `shared`, so this cannot offer
 * a move the API would refuse. Completing and cancelling explain themselves in
 * a dialog first.
 */
export function WorkOrderStatusControl({
  workOrder,
  onVersionConflict,
  returnFocusTo,
}: {
  readonly workOrder: WorkOrderDetail;
  readonly onVersionConflict: (change: WorkOrderConflictChange) => void;
  /** Where focus goes when the button that opened a dialog has disappeared. */
  readonly returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [completing, setCompleting] = useState(false);
  const changeStatus = useChangeWorkOrderStatus(workOrder.id);
  // One key per target status, held across a failed retry — a revert from
  // `COMPLETED` writes compensating `RETURN` stock movements (§6.4), so a
  // retried click after a lost response must replay rather than mint a
  // second one. Cleared on success (the attempt is over) and on a version
  // conflict (the next attempt reads fresh data, so it is a new attempt).
  const pendingKeysRef = useRef<Partial<Record<WorkOrderStatus, string>>>({});

  async function applyTransition(status: WorkOrderStatus): Promise<void> {
    const key = pendingKeysRef.current[status] ?? crypto.randomUUID();
    pendingKeysRef.current[status] = key;
    try {
      const response = await changeStatus.mutateAsync({
        input: { status, version: workOrder.version },
        idempotencyKey: key,
      });
      delete pendingKeysRef.current[status];
      notifySuccess(`Status ändrad till ${workOrderStatus(status).label}.`);
      for (const warning of response.warnings) {
        notifyWarning(warning);
      }
      setConfirmingCancel(false);
    } catch (error) {
      if (isConflictError(error)) {
        delete pendingKeysRef.current[status];
        setConfirmingCancel(false);
        onVersionConflict({
          label: 'Status',
          value: workOrderStatus(status).label,
        });
        return;
      }
      // The key is kept: a retry of this exact attempt must replay.
      notifyError(error);
    }
  }

  function handleTransitionClick(status: WorkOrderStatus): void {
    if (status === 'COMPLETED') {
      setCompleting(true);
      return;
    }
    if (status === 'CANCELLED') {
      setConfirmingCancel(true);
      return;
    }
    void applyTransition(status);
  }

  const { next, others, canCancel } = workOrderSteps(workOrder.status);

  return (
    <>
      {next === undefined ? null : (
        <Button
          type="button"
          size="lg"
          className="text-sm max-md:flex-1"
          isPending={changeStatus.isPending}
          onClick={() => {
            handleTransitionClick(next);
          }}
        >
          {actionLabel(workOrder.status, next)}
        </Button>
      )}
      {others.length === 0 && !canCancel ? null : (
        <MoreActions
          from={workOrder.status}
          others={others}
          canCancel={canCancel}
          disabled={changeStatus.isPending}
          onChoose={handleTransitionClick}
        />
      )}

      <ConfirmDialog
        open={confirmingCancel}
        onOpenChange={setConfirmingCancel}
        title="Avbryt arbetsorder"
        returnFocusTo={returnFocusTo}
        description="Arbetsordern markeras som avbruten och kan inte skrivas till igen. Detta går inte att ångra — en ny arbetsorder kan skapas vid behov."
        confirmLabel="Avbryt arbetsorder"
        isPending={changeStatus.isPending}
        onConfirm={() => {
          void applyTransition('CANCELLED');
        }}
      />

      <CompleteWorkOrderDialog
        workOrder={workOrder}
        open={completing}
        onOpenChange={setCompleting}
        onVersionConflict={onVersionConflict}
        returnFocusTo={returnFocusTo}
      />
    </>
  );
}
