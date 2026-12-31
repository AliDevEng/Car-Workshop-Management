'use client';

import { ClipboardListIcon, FileTextIcon } from 'lucide-react';
import Link from 'next/link';
import { ore, type WorkOrderHistoryEntry } from 'shared';
import { QueryError } from '@/components/admin/query-error';
import { workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { EmptyState, TableSkeleton } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { workOrderHref } from '@/lib/admin/admin-urls';
import {
  useCustomerWorkOrderHistory,
  useVehicleWorkOrderHistory,
} from '@/lib/api/work-orders';
import { formatCurrency } from '@/lib/format/currency';
import { formatDate } from '@/lib/format/date';

function HistoryRow({ entry }: { readonly entry: WorkOrderHistoryEntry }) {
  const name = entry.number ?? 'Utkast';
  return (
    <li className="flex items-center rounded-sharp border border-border">
      <Link
        href={workOrderHref(entry.id)}
        className="grid min-h-14 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sharp px-3 py-2 hover:bg-accent focus-visible:bg-accent"
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {entry.description}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {entry.completedAt === null
              ? `Skapad ${formatDate(entry.createdAt)}`
              : `Slutförd ${formatDate(entry.completedAt)}`}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <StatusBadge status={workOrderStatus(entry.status)} />
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatCurrency(ore(entry.totals.roundedGrossOre))}
          </span>
        </span>
      </Link>
      <Link
        href={workOrderHref(entry.id, 'dokument')}
        aria-label={`Dokument för ${name}, ${entry.description}`}
        title="Dokument"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sharp text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <FileTextIcon aria-hidden="true" className="size-4" />
      </Link>
    </li>
  );
}

function HistoryCard({
  query,
  title,
  description,
  emptyMessage,
}: {
  readonly query: ReturnType<typeof useVehicleWorkOrderHistory>;
  readonly title: string;
  readonly description: string;
  readonly emptyMessage: string;
}) {
  const entries = query.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <Card role="region" aria-label={title} className="rounded-soft">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {query.isPending ? (
          <TableSkeleton rows={3} columns={2} />
        ) : entries.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {entries.map((entry) => (
              <HistoryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        ) : query.error === null ? (
          <EmptyState inline icon={ClipboardListIcon} message={emptyMessage} />
        ) : null}

        {/* Below what has been read already, which stays. */}
        {query.error === null ? null : (
          <QueryError
            error={query.error}
            fallback="Arbetsorderhistoriken kunde inte visas."
            onRetry={() => {
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch());
            }}
          />
        )}
        {query.hasNextPage && query.error === null ? (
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
            Visa äldre jobb
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** F9.7.1 — the vehicle's newest-first service history (§6.3, B6.8). */
export function VehicleWorkOrderHistory({
  vehicleId,
}: {
  readonly vehicleId: string;
}) {
  return (
    <HistoryCard
      query={useVehicleWorkOrderHistory(vehicleId)}
      title="Arbetsorderhistorik"
      description="Alla jobb på fordonet, även från tidigare ägare. Dokumenten finns på varje arbetsorder."
      emptyMessage="Inga arbetsordrar registrerade för fordonet än."
    />
  );
}

/** F9.7.1 — the jobs billed to this customer, whoever owns the car today. */
export function CustomerWorkOrderHistory({
  customerId,
}: {
  readonly customerId: string;
}) {
  return (
    <HistoryCard
      query={useCustomerWorkOrderHistory(customerId)}
      title="Jobb som fakturerats kunden"
      description="Jobben följer kunden, inte bilen. Här finns även jobb på bilar som har bytt ägare. En tidigare ägares jobb finns på fordonets egen sida."
      emptyMessage="Inga jobb har fakturerats kunden än."
    />
  );
}
