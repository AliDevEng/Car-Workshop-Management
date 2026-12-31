'use client';

import { InboxIcon } from 'lucide-react';
import { useState } from 'react';
import {
  BOOKING_REQUEST_STATUS_LABELS,
  BOOKING_REQUEST_STATUSES,
  type BookingRequest,
} from 'shared';
import { DataTable, type DataTableColumn } from '@/components/admin/data-table';
import { ListPage } from '@/components/admin/list-page';
import { QueryError } from '@/components/admin/query-error';
import { EmptyState, TableSkeleton } from '@/components/admin/states';
import { bookingRequestStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ALL_REQUEST_STATUSES,
  type RequestFilter,
} from '@/lib/admin/admin-urls';
import { useBookingRequests } from '@/lib/api/bookings';
import { formatDate, formatDateOnly } from '@/lib/format/date';

const PAGE_SIZE = 25;

const FILTERS: readonly RequestFilter[] = [
  ALL_REQUEST_STATUSES,
  ...BOOKING_REQUEST_STATUSES,
];

function filterLabel(filter: RequestFilter): string {
  return filter === ALL_REQUEST_STATUSES
    ? 'Alla statusar'
    : BOOKING_REQUEST_STATUS_LABELS[filter];
}

const COLUMNS: readonly DataTableColumn<BookingRequest>[] = [
  {
    id: 'customerName',
    header: 'Kund',
    cell: (request) => (
      <span className="min-w-0">
        <span className="block truncate font-medium">
          {request.customerName}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {request.phone}
        </span>
      </span>
    ),
  },
  {
    id: 'regNr',
    header: 'Regnr',
    // An em dash, not the word 'Saknas' repeated down the column.
    cell: (request) => (
      <span className="tabular-nums">{request.regNr ?? '—'}</span>
    ),
  },
  {
    id: 'requestedDate',
    header: 'Önskat datum',
    cell: (request) =>
      request.requestedDate === null
        ? 'Flexibelt'
        : formatDateOnly(request.requestedDate),
  },
  {
    id: 'submittedAt',
    header: 'Inkommen',
    hideBelow: 'lg',
    cell: (request) => (
      <span className="tabular-nums">{formatDate(request.submittedAt)}</span>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    mobile: 'trailing',
    cell: (request) => (
      <span className="flex items-center gap-2">
        <StatusBadge status={bookingRequestStatus(request.status)} />
        {request.status === 'SPAM' ? <Badge tone="oxide">Granska</Badge> : null}
      </span>
    ),
  },
];

/** The booking requests from the public site (F8.1). Key it on the filter: a
 * new one starts at its first page. */
export function BookingRequestInbox({
  filter,
  onFilterChange,
  onOpen,
}: {
  readonly filter: RequestFilter;
  readonly onFilterChange: (filter: RequestFilter) => void;
  readonly onOpen: (request: BookingRequest) => void;
}) {
  const [cursors, setCursors] = useState<readonly string[]>([]);
  const cursor = cursors.at(-1);
  const query = useBookingRequests({
    ...(filter === ALL_REQUEST_STATUSES ? {} : { status: filter }),
    ...(cursor === undefined ? {} : { cursor }),
    limit: PAGE_SIZE,
  });

  return (
    <ListPage
      filters={
        <Select
          value={filter}
          onValueChange={(next) => {
            const chosen = FILTERS.find((option) => option === next);
            if (chosen !== undefined) {
              onFilterChange(chosen);
            }
          }}
        >
          <SelectTrigger aria-label="Filtrera på status" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTERS.map((option) => (
              <SelectItem key={option} value={option}>
                {filterLabel(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
      table={
        query.error !== null ? (
          <QueryError
            error={query.error}
            fallback="Förfrågningarna kunde inte visas."
            onRetry={() => {
              void query.refetch();
            }}
          />
        ) : query.data === undefined ? (
          <TableSkeleton columns={COLUMNS.length} />
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={query.data.data}
            rowKey={(request) => request.id}
            caption="Bokningsförfrågningar"
            onRowActivate={onOpen}
            empty={
              <EmptyState
                icon={InboxIcon}
                message={
                  filter === 'PENDING'
                    ? 'Inga obehandlade förfrågningar. Bra jobbat.'
                    : 'Inga förfrågningar matchar filtret.'
                }
              />
            }
            pagination={{
              nextCursor: query.data.nextCursor,
              canGoBack: cursors.length > 0,
              isLoading: query.isFetching,
              onNext: () => {
                const next = query.data.nextCursor;
                if (next !== null) {
                  setCursors((stack) => [...stack, next]);
                }
              },
              onPrevious: () => {
                setCursors((stack) => stack.slice(0, -1));
              },
            }}
          />
        )
      }
    />
  );
}
