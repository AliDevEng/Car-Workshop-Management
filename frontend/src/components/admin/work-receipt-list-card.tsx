'use client';

import { ReceiptTextIcon } from 'lucide-react';
import Link from 'next/link';
import { ore, type WorkOrderDetail, type WorkReceiptListItem } from 'shared';
import { CreateWorkReceiptDialog } from '@/components/admin/create-work-receipt-dialog';
import { workReceiptStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from '@/components/admin/states';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ApiError } from '@/lib/api';
import { useWorkOrderWorkReceipts } from '@/lib/api/work-receipts';
import { formatCurrency } from '@/lib/format/currency';
import { formatDateOnly } from '@/lib/format/date';

/**
 * F14.2.1 — the work order's arbetskvitton, newest revision first, embedded on
 * its detail page exactly as `QuoteListCard` is.
 *
 * The create button is offered only on a **completed** order with lines, which
 * is the one rule this document has that a quote does not: a quote is a
 * conversation about work not yet done, a receipt is the record of work that is
 * finished. `loadWorkOrderForReceipt` enforces the same thing server-side, so
 * the disabled button and its reason are a courtesy, not the guard.
 */
export function WorkReceiptListCard({
  workOrder,
}: {
  readonly workOrder: WorkOrderDetail;
}) {
  const receiptsQuery = useWorkOrderWorkReceipts(workOrder.id, { limit: 20 });

  const error =
    receiptsQuery.error === null
      ? null
      : receiptsQuery.error instanceof ApiError
        ? receiptsQuery.error
        : ApiError.invalidResponse('Arbetskvittona kunde inte visas.');

  const canCreate =
    workOrder.status === 'COMPLETED' && workOrder.lines.length > 0;
  const blockedReason =
    workOrder.status !== 'COMPLETED'
      ? 'Ett arbetskvitto skapas först när arbetsordern är slutförd.'
      : workOrder.lines.length === 0
        ? 'Arbetsordern har inga rader att kvittera.'
        : null;

  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Arbetskvitton</CardTitle>
        <CardAction>
          <CreateWorkReceiptDialog
            workOrderId={workOrder.id}
            odometerKmOut={workOrder.odometerKmOut}
            disabled={!canCreate}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {blockedReason === null ? null : (
          <p className="text-xs text-muted-foreground">{blockedReason}</p>
        )}

        {error !== null ? (
          <ErrorState
            message={error.message}
            onRetry={() => {
              void receiptsQuery.refetch();
            }}
            {...(error.requestId === undefined
              ? {}
              : { requestId: error.requestId })}
          />
        ) : receiptsQuery.isPending ? (
          <TableSkeleton rows={2} columns={3} />
        ) : (receiptsQuery.data?.data.length ?? 0) === 0 ? (
          <EmptyState
            inline
            icon={ReceiptTextIcon}
            message="Inga arbetskvitton skapade än."
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {receiptsQuery.data?.data.map((receipt: WorkReceiptListItem) => (
              <li key={receipt.id}>
                <Link
                  href={`/admin/arbetsordrar/${workOrder.id}/arbetskvitton/${receipt.id}`}
                  className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sharp border border-border px-3 py-2 hover:bg-accent focus-visible:bg-accent"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {receipt.number ??
                        `Utkast v${String(receipt.revision)}`}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Utfört {formatDateOnly(receipt.performedOn)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge status={workReceiptStatus(receipt.status)} />
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatCurrency(ore(receipt.totals.roundedGrossOre))}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
