import { BellRingIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import {
  DASHBOARD_ACTION_LIMIT,
  UNASSIGNED_WORK_ORDERS,
  type Dashboard,
} from 'shared';
import { Badge } from '@/components/ui/badge';
import {
  bookingHref,
  bookingRequestHref,
  bookingsHref,
  workOrdersHref,
} from '@/lib/admin/admin-urls';
import {
  formatDate,
  formatRelative,
  formatTime,
  formatWeekdayDate,
} from '@/lib/format/date';
import { Panel, PanelLink, PanelRow, RowSkeleton } from './panel';
import { bookingVehicleLabel } from '@/lib/admin/booking-label';

function Queue({
  title,
  scope,
  emptyText,
  isEmpty,
  children,
}: {
  readonly title: string;
  /** What the queue applies to: a date, or right now. */
  readonly scope: string;
  readonly emptyText: string;
  readonly isEmpty: boolean;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div>
        <h3 id={headingId} className="text-sm font-medium">
          {title}
        </h3>
        <p className="text-xs text-muted-foreground">{scope}</p>
      </div>
      {isEmpty ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        children
      )}
    </section>
  );
}

function PendingRequests({ data }: { readonly data: Dashboard }) {
  return (
    <Queue
      title="Obesvarade förfrågningar"
      scope="Just nu, de som väntat längst först."
      emptyText="Inga förfrågningar väntar på svar."
      isEmpty={data.pendingRequests.length === 0}
    >
      {data.pendingRequests.map((request) => (
        <PanelRow key={request.id} href={bookingRequestHref(request.id)}>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {request.customerName}
              {request.regNr === null ? '' : ` · ${request.regNr}`}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              Inkom för {formatRelative(request.submittedAt)} ·{' '}
              {formatDate(request.submittedAt)}
            </span>
          </span>
        </PanelRow>
      ))}
      {data.unhandledBookingRequests > data.pendingRequests.length ? (
        <PanelLink
          href={bookingsHref({ vy: 'forfragningar', status: 'PENDING' })}
        >
          Visa alla {data.unhandledBookingRequests} förfrågningar
        </PanelLink>
      ) : null}
    </Queue>
  );
}

function UnassignedBookings({ data }: { readonly data: Dashboard }) {
  const bookings = data.unassignedBookings;
  return (
    <Queue
      title="Bokningar utan mekaniker"
      scope={`Gäller ${formatWeekdayDate(data.date)}.`}
      emptyText="Inga bokningar saknar mekaniker den här dagen."
      isEmpty={bookings.length === 0}
    >
      {bookings.slice(0, DASHBOARD_ACTION_LIMIT).map((booking) => (
        <PanelRow
          key={booking.id}
          href={bookingHref(booking, data.date)}
          className="grid-cols-[88px_minmax(0,1fr)]"
        >
          <span className="text-sm font-medium tabular-nums">
            {formatTime(booking.startsAt)}-{formatTime(booking.endsAt)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {bookingVehicleLabel(booking)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {booking.customer.name}
            </span>
          </span>
        </PanelRow>
      ))}
      {bookings.length > DASHBOARD_ACTION_LIMIT ? (
        <PanelLink href={bookingsHref({ vy: 'dag', date: data.date })}>
          Visa alla {bookings.length} i planeringen
        </PanelLink>
      ) : null}
    </Queue>
  );
}

/**
 * A link at every count, zero included: it is the way to the shared queue, and
 * a row that disappears takes the route with it.
 */
function UnassignedWorkOrders({ count }: { readonly count: number }) {
  return (
    <PanelRow
      href={workOrdersHref({ assignedUserId: UNASSIGNED_WORK_ORDERS })}
      className="grid-cols-[minmax(0,1fr)_auto]"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-balance">
          Arbetsordrar utan mekaniker
        </span>
        <span className="block text-xs text-muted-foreground">
          {count === 0
            ? 'Just nu har alla aktiva ordrar en mekaniker.'
            : 'Aktiva just nu. Öppna listan.'}
        </span>
      </span>
      <Badge tone={count === 0 ? 'neutral' : 'hivis'} className="tabular-nums">
        {count}
      </Badge>
    </PanelRow>
  );
}

/**
 * What somebody has to take care of. The same in both views: work nobody has
 * taken belongs to everyone.
 */
export function DashboardAttention({
  data,
}: {
  readonly data: Dashboard | undefined;
}) {
  return (
    <Panel
      title="Behöver hanteras"
      description="Hela verkstadens gemensamma köer."
      icon={BellRingIcon}
      accent="amber"
    >
      {data === undefined ? (
        <RowSkeleton rows={5} />
      ) : (
        <div className="flex flex-col gap-5">
          <PendingRequests data={data} />
          <UnassignedBookings data={data} />
          <UnassignedWorkOrders count={data.unassignedWorkOrderCount} />
        </div>
      )}
    </Panel>
  );
}
