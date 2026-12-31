'use client';

import { ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode, RefObject } from 'react';
import type { WorkOrderDetail } from 'shared';
import { PhoneLink } from '@/components/admin/booking/details-list';
import { useCurrentUser } from '@/components/admin/current-user';
import { BackLink, RecordHeader } from '@/components/admin/record-header';
import { workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { workOrdersReturnHref } from '@/lib/admin/admin-urls';
import { useListSearch } from '@/lib/admin/use-list-place';

/** Which car, how far along, and what to do next. */
export function WorkOrderHeader({
  workOrder,
  headingRef,
  saveStatus,
  actions,
}: {
  readonly workOrder: WorkOrderDetail;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  /** Absent on a locked order, where there is nothing to save. */
  readonly saveStatus: ReactNode;
  readonly actions: ReactNode;
}) {
  const search = useListSearch(useCurrentUser().id);
  return (
    <RecordHeader
      title={`${workOrder.vehicle.registrationNumberDisplay} · ${workOrder.number ?? 'Arbetsorder'}`}
      headingRef={headingRef}
      back={
        // To the list as it was left, or to active work (§8.1).
        <BackLink
          label="Tillbaka till arbetsordrarna"
          href={workOrdersReturnHref(search ?? '')}
          // The list puts itself back where it was; see `useReturnToPlace`.
          scroll={search === null}
        />
      }
      saveStatus={saveStatus}
      badge={<StatusBadge status={workOrderStatus(workOrder.status)} />}
      actions={actions}
    />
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
