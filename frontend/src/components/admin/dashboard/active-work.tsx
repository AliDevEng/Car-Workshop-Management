import { ClipboardListIcon } from 'lucide-react';
import type { Dashboard, DashboardWorkOrder } from 'shared';
import { workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { EmptyState } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { workOrdersHref, type DashboardView } from '@/lib/admin/admin-urls';
import { Panel, PanelLink, PanelRow, RowSkeleton } from './panel';

function orderDescription(
  order: DashboardWorkOrder,
  view: DashboardView,
): string {
  const vehicle = `${order.vehicle.registrationNumberDisplay} · ${order.vehicle.make} ${order.vehicle.model}`;
  if (view === 'mina') {
    return vehicle;
  }
  return `${vehicle} · ${order.assignedUser?.name ?? 'Ej tilldelad'}`;
}

/** The latest active work orders. They do not follow the selected date. */
export function DashboardActiveWork({
  data,
  view,
  userId,
}: {
  readonly data: Dashboard | undefined;
  readonly view: DashboardView;
  readonly userId: string;
}) {
  const isMine = view === 'mina';

  return (
    <Panel
      title={isMine ? 'Mina arbetsordrar' : 'Aktiva arbetsordrar'}
      description="Läget just nu, oavsett valt datum."
      icon={ClipboardListIcon}
      accent="lilac"
      action={
        data === undefined ? null : (
          <Badge tone="neutral" className="tabular-nums">
            {data.activeWorkOrderCount}{' '}
            {data.activeWorkOrderCount === 1 ? 'aktiv' : 'aktiva'}
          </Badge>
        )
      }
    >
      {data === undefined ? (
        <RowSkeleton rows={3} />
      ) : data.activeWorkOrders.length === 0 ? (
        <EmptyState
          inline
          icon={ClipboardListIcon}
          message={
            isMine
              ? 'Du har inga aktiva arbetsordrar.'
              : 'Det finns inga aktiva arbetsordrar.'
          }
          className="py-1"
        />
      ) : (
        <div className="flex flex-col gap-2">
          {data.activeWorkOrders.map((order) => (
            <PanelRow
              key={order.id}
              href={`/admin/arbetsordrar/${order.id}`}
              className="min-h-16 sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {order.number ?? 'Utkast'} · {order.description}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {orderDescription(order, view)}
                </span>
              </span>
              <StatusBadge
                status={workOrderStatus(order.status)}
                className="max-sm:justify-self-start"
              />
            </PanelRow>
          ))}
          <PanelLink
            href={workOrdersHref(isMine ? { assignedUserId: userId } : {})}
          >
            {data.activeWorkOrderCount > data.activeWorkOrders.length
              ? `Visa alla ${String(data.activeWorkOrderCount)} aktiva`
              : 'Öppna arbetsordrarna'}
          </PanelLink>
        </div>
      )}
    </Panel>
  );
}
