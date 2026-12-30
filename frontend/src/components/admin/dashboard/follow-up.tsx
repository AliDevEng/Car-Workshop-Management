import { BoxesIcon, CarFrontIcon } from 'lucide-react';
import type { Dashboard } from 'shared';
import { EmptyState } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { formatDateOnly } from '@/lib/format/date';
import { Panel, PanelLink, PanelRow, RowSkeleton } from './panel';

const inspectionsHref = '/admin/fordon?besiktning=60-dagar';
const lowStockHref = '/admin/lager?lowStock=true';
const INSPECTION_ROWS = 5;

function Inspections({ data }: { readonly data: Dashboard }) {
  const shown = data.inspectionsDueSoon.slice(0, INSPECTION_ROWS);
  const hiddenCount = data.inspectionsDueSoonCount - shown.length;

  return (
    <div className="flex flex-col gap-2">
      {shown.length === 0 ? (
        <EmptyState
          inline
          icon={CarFrontIcon}
          message="Inga fordon behöver besiktas inom 60 dagar."
          className="py-1"
        />
      ) : (
        shown.map((vehicle) => (
          <PanelRow
            key={vehicle.id}
            href={`${inspectionsHref}#vehicle-${vehicle.id}`}
            className="grid-cols-[minmax(0,1fr)_auto]"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {vehicle.registrationNumberDisplay} · {vehicle.make}{' '}
                {vehicle.model}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {vehicle.customer === null
                  ? 'Ingen kund kopplad'
                  : vehicle.customer.name}
              </span>
            </span>
            <span className="text-sm tabular-nums">
              {formatDateOnly(vehicle.nextInspectionDueDate)}
            </span>
          </PanelRow>
        ))
      )}
      {/* Always a way through to the full list, not only when rows are hidden:
          this is the dashboard's only route to it. */}
      <PanelLink href={inspectionsHref}>
        {hiddenCount > 0
          ? `Visa ${String(hiddenCount)} till`
          : 'Öppna besiktningslistan'}
      </PanelLink>
    </div>
  );
}

/** A link at every count, zero included, for the same reason as above. */
function LowStock({ count }: { readonly count: number }) {
  return (
    <PanelRow href={lowStockHref} className="grid-cols-[minmax(0,1fr)_auto]">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-balance">
          Artiklar under minsta saldo
        </span>
        <span className="block text-xs text-muted-foreground">
          {count === 0
            ? 'Inget behöver fyllas på just nu.'
            : 'Öppna bristlistan.'}
        </span>
      </span>
      <Badge tone={count === 0 ? 'neutral' : 'hivis'} className="tabular-nums">
        {count}
      </Badge>
    </PanelRow>
  );
}

/** Calls to make and parts to order: useful, but after the day's work. */
export function DashboardFollowUp({
  data,
}: {
  readonly data: Dashboard | undefined;
}) {
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <Panel
        title="Besiktning inom 60 dagar"
        description="Ringlistan, med närmaste datum först."
        icon={CarFrontIcon}
        accent="teal"
        action={
          data === undefined ? null : (
            <Badge
              tone={data.inspectionsDueSoonCount === 0 ? 'neutral' : 'hivis'}
              className="tabular-nums"
            >
              {data.inspectionsDueSoonCount}
            </Badge>
          )
        }
      >
        {data === undefined ? (
          <RowSkeleton rows={3} />
        ) : (
          <Inspections data={data} />
        )}
      </Panel>

      <Panel
        title="Lager"
        description="Artiklar som behöver fyllas på."
        icon={BoxesIcon}
        accent="amber"
      >
        {data === undefined ? (
          <RowSkeleton rows={1} />
        ) : (
          <LowStock count={data.lowStockArticles} />
        )}
      </Panel>
    </div>
  );
}
