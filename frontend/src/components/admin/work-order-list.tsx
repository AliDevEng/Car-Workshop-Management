'use client';

import { ClipboardListIcon, PlusIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { WorkOrderListItem } from 'shared';
import { useCurrentUser } from '@/components/admin/current-user';
import { DataTable } from '@/components/admin/data-table';
import { ListPage } from '@/components/admin/list-page';
import { NewWorkOrderSheet } from '@/components/admin/new-work-order-sheet';
import { PageHeader } from '@/components/admin/page-header';
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from '@/components/admin/states';
import { WORK_ORDER_COLUMNS } from '@/components/admin/work-order-columns';
import { WorkOrderFilters } from '@/components/admin/work-order-filters';
import { Button } from '@/components/ui/button';
import { workOrderHref } from '@/lib/admin/admin-urls';
import { useWorkOrdersUrl } from '@/lib/admin/use-work-orders-url';
import {
  readListPlace,
  rememberListPlace,
} from '@/lib/admin/work-order-return';
import { workOrderListParams } from '@/lib/admin/work-order-views';
import { ApiError } from '@/lib/api';
import { useUserRoster } from '@/lib/api/users';
import { useWorkOrders } from '@/lib/api/work-orders';

const PAGE_SIZE = 25;

/**
 * Scrolls back to the row somebody left, once the rows are there.
 *
 * The browser does this for a page that scrolls. Here `<main>` scrolls, and it
 * stays in place while the page inside it changes.
 */
function useReturnToPlace(search: string, isReady: boolean) {
  const userId = useCurrentUser().id;
  const listRef = useRef<HTMLDivElement>(null);
  const hasReturned = useRef(false);

  useEffect(() => {
    if (!isReady || hasReturned.current) {
      return;
    }
    hasReturned.current = true;
    const place = readListPlace(window.sessionStorage, userId);
    if (place?.search === search && window.location.hash === '') {
      listRef.current?.closest('main')?.scrollTo({ top: place.scrollTop });
    }
  }, [isReady, search, userId]);

  return {
    listRef,
    remember: (): void => {
      rememberListPlace(window.sessionStorage, {
        userId,
        search,
        scrollTop: listRef.current?.closest('main')?.scrollTop ?? 0,
      });
    },
  };
}

/** F13.7.1 — the order list. Active work unless the address says otherwise. */
export function WorkOrderListPage() {
  const router = useRouter();
  const { id: userId } = useCurrentUser();
  const { url, listSearch, filter, showPage, openForm, closeForm } =
    useWorkOrdersUrl();
  const roster = useUserRoster();
  const query = useWorkOrders(workOrderListParams(url, PAGE_SIZE));
  const { listRef, remember } = useReturnToPlace(listSearch, query.isSuccess);

  const error =
    query.error === null
      ? null
      : query.error instanceof ApiError
        ? query.error
        : ApiError.invalidResponse('Arbetsorderlistan kunde inte visas.');

  return (
    <div
      ref={listRef}
      className="flex flex-col gap-6"
      // Captured, because the link or row that was pressed leaves the page.
      onClickCapture={remember}
    >
      <PageHeader
        breadcrumb={[
          { label: 'Admin', href: '/admin' },
          { label: 'Arbetsordrar' },
        ]}
        icon={ClipboardListIcon}
        accent="lilac"
        title="Arbetsordrar"
        description="Verkstadens arbetsordrar, den senast skapade först."
        actions={
          <Button type="button" size="lg" onClick={openForm}>
            <PlusIcon aria-hidden="true" />
            Ny arbetsorder
          </Button>
        }
      />

      <ListPage
        filters={
          <WorkOrderFilters
            url={url}
            userId={userId}
            mechanics={roster.data?.data ?? []}
            onFilter={filter}
          />
        }
        table={
          error !== null ? (
            <ErrorState
              message={error.message}
              onRetry={() => {
                void query.refetch();
              }}
              {...(error.requestId === undefined
                ? {}
                : { requestId: error.requestId })}
            />
          ) : query.data === undefined ? (
            <TableSkeleton columns={WORK_ORDER_COLUMNS.length} />
          ) : (
            <DataTable
              columns={WORK_ORDER_COLUMNS}
              rows={query.data.data}
              rowKey={(order: WorkOrderListItem) => order.id}
              caption="Arbetsordrar"
              rowHref={(order: WorkOrderListItem) => workOrderHref(order.id)}
              onRowActivate={(order: WorkOrderListItem) => {
                router.push(workOrderHref(order.id));
              }}
              empty={
                <EmptyState
                  icon={ClipboardListIcon}
                  message="Inga arbetsordrar matchar urvalet."
                />
              }
              pagination={{
                nextCursor: query.data.nextCursor,
                canGoBack: url.cursors.length > 0,
                isLoading: query.isFetching,
                onNext: () => {
                  const next = query.data.nextCursor;
                  if (next !== null) {
                    showPage([...url.cursors, next]);
                  }
                },
                onPrevious: () => {
                  showPage(url.cursors.slice(0, -1));
                },
              }}
            />
          )
        }
      />

      {url.ny ? (
        <NewWorkOrderSheet
          key={`${url.customerId ?? ''} ${url.vehicleId ?? ''}`}
          customerId={url.customerId}
          vehicleId={url.vehicleId}
          onClose={closeForm}
        />
      ) : null}
    </div>
  );
}
