import {
  CheckCircle2Icon,
  TimerIcon,
  TruckIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { Dashboard } from 'shared';
import {
  accentEdge,
  accentInk,
  accentSurface,
  type Accent,
} from '@/components/admin/accent';
import { Skeleton } from '@/components/ui/skeleton';
import { bookingsHref, workOrdersHref } from '@/lib/admin/admin-urls';
import { cn } from '@/lib/utils';

/**
 * One pastel operational summary (ADMIN_PANEL_REDESIGN.md §5.1).
 *
 * The category colour says which part of the workshop the number belongs to;
 * it is not a status. The wording carries the state — a card reading `0` says
 * "Inget väntar just nu" rather than going grey and looking broken, and one
 * with work in it names what opening the card will show.
 */
function SummaryCard({
  href,
  label,
  hint,
  count,
  icon,
  accent,
}: {
  readonly href: string;
  readonly label: string;
  readonly hint: string;
  readonly count: number | undefined;
  readonly icon: LucideIcon;
  readonly accent: Accent;
}) {
  const Icon = icon;

  return (
    <Link
      href={href}
      className={cn(
        'group/summary flex min-h-28 min-w-0 flex-col justify-between gap-3 rounded-soft border p-4',
        accentSurface(accent),
        accentEdge(accent),
        'transition-shadow hover:shadow-md focus-visible:shadow-md',
      )}
    >
      <span className="flex items-start justify-between gap-3">
        {/* Wraps rather than truncates: in a narrow column these became
            "Besiktning i…" and "Artiklar und…", which is not a label
            (UI_UX_AUDIT H1). */}
        <span className="min-w-0 text-sm font-medium text-balance text-foreground">
          {label}
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-soft bg-card">
          <Icon
            aria-hidden="true"
            className={cn('size-5', accentInk(accent))}
          />
        </span>
      </span>
      <span className="flex items-baseline gap-2">
        {count === undefined ? (
          <Skeleton className="h-8 w-12 rounded-sharp" />
        ) : (
          <span className="type-display text-3xl font-semibold tabular-nums text-foreground">
            {count}
          </span>
        )}
        <span className="min-w-0 text-xs text-muted-foreground">
          {count === 0 ? 'Inget väntar just nu' : hint}
        </span>
      </span>
    </Link>
  );
}

/** The whole workshop's queues right now, whichever day or view is chosen. */
export function DashboardSummary({
  data,
}: {
  readonly data: Dashboard | undefined;
}) {
  return (
    /*
     * Four across on a roomy desktop, two on a tablet, one on a phone. Sized
     * by the container rather than the viewport, because this row also has to
     * survive being narrowed by a future context column.
     */
    <section
      aria-labelledby="dashboard-summary"
      className="@container flex flex-col gap-2"
    >
      <h2
        id="dashboard-summary"
        className="text-sm font-medium text-muted-foreground"
      >
        Just nu i hela verkstaden
      </h2>
      <div className="grid gap-3 @md:grid-cols-2 @4xl:grid-cols-4">
        <SummaryCard
          href={bookingsHref({ vy: 'forfragningar', status: 'PENDING' })}
          label="Obehandlade förfrågningar"
          hint="Öppna inkorgen"
          count={data?.unhandledBookingRequests}
          icon={TimerIcon}
          accent="amber"
        />
        <SummaryCard
          href={workOrdersHref({ status: 'IN_PROGRESS' })}
          label="Pågår"
          hint="Öppna arbetsordrarna"
          count={data?.inProgress}
          icon={WrenchIcon}
          accent="blue"
        />
        <SummaryCard
          href={workOrdersHref({ status: 'AWAITING_PARTS' })}
          label="Väntar på delar"
          hint="Öppna arbetsordrarna"
          count={data?.awaitingParts}
          icon={TruckIcon}
          accent="peach"
        />
        <SummaryCard
          href={workOrdersHref({ status: 'READY_FOR_PICKUP' })}
          label="Klara för hämtning"
          hint="Ring kunden"
          count={data?.readyForPickup}
          icon={CheckCircle2Icon}
          accent="mint"
        />
      </div>
    </section>
  );
}
