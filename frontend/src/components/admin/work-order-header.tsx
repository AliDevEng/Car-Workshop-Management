'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode, RefObject } from 'react';
import type { WorkOrderDetail } from 'shared';
import { PhoneLink } from '@/components/admin/booking/details-list';
import { useCurrentUser } from '@/components/admin/current-user';
import { workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { workOrdersReturnHref } from '@/lib/admin/admin-urls';
import { useListSearch } from '@/lib/admin/use-list-place';

/** To the list as it was left, or to active work (§8.1). */
function BackToList() {
  const search = useListSearch(useCurrentUser().id);
  return (
    <Link
      href={workOrdersReturnHref(search ?? '')}
      // The list puts itself back where it was; see `useReturnToPlace`.
      scroll={search === null}
      aria-label="Tillbaka till arbetsordrarna"
      className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-sharp hover:bg-accent"
    >
      <ChevronLeftIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}

/**
 * Which car, how far along, and what to do next — in sight however far down the
 * order somebody has scrolled (ADMIN_PANEL_REDESIGN.md §8.2).
 *
 * One row, two on a phone. Everything that is only read once is below it and
 * scrolls away.
 */
export function WorkOrderHeader({
  workOrder,
  headingRef,
  saveStatus,
  actions,
}: {
  readonly workOrder: WorkOrderDetail;
  /** Takes focus when the control that had it is gone. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  /** Absent on a locked order, where there is nothing to save. */
  readonly saveStatus: ReactNode;
  readonly actions: ReactNode;
}) {
  return (
    // The negative margins are `<main>`'s own padding (`admin-shell.tsx`), so
    // that nothing shows beside or above the header. So is the negative offset:
    // sticking is measured from inside the padding.
    <header className="sticky -top-5 z-20 -mx-4 -mt-5 flex flex-wrap items-center gap-x-3 border-b border-border bg-background px-4 py-2 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
      <BackToList />
      <div className="min-w-0 flex-1 md:max-w-md md:flex-initial">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="truncate font-heading text-lg leading-6 font-semibold outline-none"
        >
          {workOrder.vehicle.registrationNumberDisplay} ·{' '}
          {workOrder.number ?? 'Arbetsorder'}
        </h1>
        {saveStatus}
      </div>
      <StatusBadge status={workOrderStatus(workOrder.status)} />
      <div className="flex min-h-11 items-center justify-end gap-2 max-md:w-full md:ml-auto">
        {actions}
      </div>
    </header>
  );
}

const FACT_LINK =
  'inline-flex min-h-11 items-center gap-1.5 rounded-sharp border border-border bg-card px-3 text-sm hover:bg-accent';

/** The car, who it belongs to and how to reach them, each one a way there. */
export function WorkOrderFacts({
  workOrder: { customer, vehicle },
}: {
  readonly workOrder: WorkOrderDetail;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/admin/kunder/${customer.id}`} className={FACT_LINK}>
        <span className="text-muted-foreground">Kund:</span>
        <span className="font-medium">{customer.name}</span>
        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
      </Link>
      <span className="px-1 text-sm [&_a]:min-h-11">
        <PhoneLink phone={customer.phone} />
      </span>
      <Link href={`/admin/fordon/${vehicle.id}`} className={FACT_LINK}>
        <span className="text-muted-foreground">Fordon:</span>
        <span className="font-medium tabular-nums">
          {vehicle.registrationNumberDisplay}
        </span>
        <span>
          {vehicle.make} {vehicle.model}
        </span>
        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
      </Link>
    </div>
  );
}
