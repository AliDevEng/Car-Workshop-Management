import { ore, type WorkOrderListItem } from 'shared';
import type { DataTableColumn } from '@/components/admin/data-table';
import { workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatCurrency } from '@/lib/format/currency';
import { formatDate } from '@/lib/format/date';
import { formatShortName } from '@/lib/format/person-name';

/** The car and the job first: that is what somebody looks for (§8.1). */
export const WORK_ORDER_COLUMNS: readonly DataTableColumn<WorkOrderListItem>[] =
  [
    {
      id: 'vehicle',
      header: 'Fordon och arbete',
      mobile: 'primary',
      cell: (order: WorkOrderListItem) => (
        // A booking's link ends in `#booking-<id>` (`bookingHref`); this id is
        // what the browser scrolls to.
        <span
          id={
            order.bookingId === null ? undefined : `booking-${order.bookingId}`
          }
          className="block min-w-0"
        >
          <span className="block truncate font-medium">
            {order.vehicle.registrationNumberDisplay} · {order.description}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {order.number ?? 'Utkast'} · {order.vehicle.make}{' '}
            {order.vehicle.model}
          </span>
        </span>
      ),
    },
    {
      id: 'customer',
      header: 'Kund',
      cell: (order: WorkOrderListItem) => order.customer.name,
    },
    {
      id: 'status',
      header: 'Status',
      mobile: 'trailing',
      /*
       * The icon alone only where the table is narrow. Both badges are rendered
       * and one is hidden, rather than branching on a breakpoint in JS: the
       * same `cell` serves the rows and the cards, and a server render does not
       * know the width.
       */
      cell: (order: WorkOrderListItem) => (
        <>
          <StatusBadge
            status={workOrderStatus(order.status)}
            compact
            className="hidden md:inline-flex xl:hidden"
          />
          <StatusBadge
            status={workOrderStatus(order.status)}
            className="md:hidden xl:inline-flex"
          />
        </>
      ),
    },
    {
      id: 'mechanic',
      header: 'Mekaniker',
      hideBelow: 'lg',
      cell: (order: WorkOrderListItem) =>
        order.assignedUser === null
          ? 'Ej tilldelad'
          : // 'Mohammad R.' — inside the workshop a first name and an initial
            // identifies a colleague, and the full name is on the work order
            // itself (owner's decision, 2026-12-21).
            formatShortName(order.assignedUser.name),
    },
    {
      id: 'createdAt',
      header: 'Skapad',
      // What the date filter filters on, so its result can be checked. Dropped
      // on narrow screens so the table never scrolls sideways.
      hideBelow: 'lg',
      cell: (order: WorkOrderListItem) => formatDate(order.createdAt),
    },
    {
      id: 'total',
      header: 'Belopp',
      numeric: true,
      cell: (order: WorkOrderListItem) =>
        formatCurrency(ore(order.totals.roundedGrossOre)),
    },
  ];
