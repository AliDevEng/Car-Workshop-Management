'use client';

import { HistoryIcon } from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { activityText } from '@/lib/admin/work-order-activity';
import { ApiError } from '@/lib/api';
import { useWorkOrderActivity } from '@/lib/api/work-orders';
import { formatDateTime } from '@/lib/format/date';

/**
 * F13.7.3 — who did what to this order, newest first.
 *
 * Not the vehicle's or the customer's service history
 * (`work-order-history.tsx`), and not the audit log: the server sends which
 * fields changed, never what they held.
 */
export function WorkOrderActivity({
  workOrderId,
}: {
  readonly workOrderId: string;
}) {
  const query = useWorkOrderActivity(workOrderId);
  const entries = query.data?.pages.flatMap((page) => page.data) ?? [];

  const error =
    query.error === null
      ? null
      : query.error instanceof ApiError
        ? query.error
        : ApiError.invalidResponse('Historiken kunde inte visas.');

  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Historik</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {query.isPending ? (
          <TableSkeleton rows={4} columns={2} />
        ) : entries.length === 0 && error === null ? (
          <EmptyState
            inline
            icon={HistoryIcon}
            message="Inget har hänt med arbetsordern än."
          />
        ) : (
          <ol className="flex flex-col">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-0.5 border-b border-border py-2.5 last:border-b-0"
              >
                <span className="text-sm break-words">
                  {activityText(entry)}
                </span>
                <span className="text-xs text-muted-foreground">
                  <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
                  {' · '}
                  {entry.user?.name ?? 'Systemet'}
                </span>
              </li>
            ))}
          </ol>
        )}

        {/* Below what has been read already, which stays. */}
        {error === null ? null : (
          <ErrorState
            message={error.message}
            onRetry={() => {
              void (entries.length === 0
                ? query.refetch()
                : query.fetchNextPage());
            }}
            {...(error.requestId === undefined
              ? {}
              : { requestId: error.requestId })}
          />
        )}

        {query.hasNextPage && error === null ? (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="self-start text-sm"
            isPending={query.isFetchingNextPage}
            onClick={() => {
              void query.fetchNextPage();
            }}
          >
            Visa äldre händelser
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
