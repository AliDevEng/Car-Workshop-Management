'use client';

import { SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import {
  UNASSIGNED_WORK_ORDERS,
  WORK_ORDER_STATUSES,
  type UserSummary,
} from 'shared';
import { workOrderStatus } from '@/components/admin/status';
import { DatePicker } from '@/components/form/date-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ALL_WORK_ORDERS, type WorkOrdersUrl } from '@/lib/admin/admin-urls';
import {
  WORK_ORDER_VIEWS,
  WORK_ORDER_VIEW_LABELS,
  activeView,
  extraFilters,
  viewTarget,
  withoutFilters,
  type WorkOrderFilter,
  type WorkOrderView,
} from '@/lib/admin/work-order-views';
import { formatDateOnly } from '@/lib/format/date';
import { cn } from '@/lib/utils';

/** Absent in the address, but a select needs a value to show. */
const ACTIVE_OPTION = 'active';
const EVERY_MECHANIC = 'everyone';

/** On a phone these are under the filters, unless one of them is chosen. */
const WIDE_ONLY_VIEWS: readonly WorkOrderView[] = ['vantar', 'klara'];

export interface WorkOrderFiltersProps {
  readonly url: WorkOrdersUrl;
  readonly userId: string;
  readonly mechanics: readonly UserSummary[];
  readonly onFilter: (next: Partial<WorkOrdersUrl>) => void;
}

function QuickViews({ url, userId, onFilter }: WorkOrderFiltersProps) {
  const current = activeView(url, userId);
  return (
    <div role="group" aria-label="Snabbval" className="flex flex-wrap gap-1">
      {WORK_ORDER_VIEWS.map((view) => (
        <Button
          key={view}
          type="button"
          size="lg"
          variant={view === current ? 'secondary' : 'ghost'}
          aria-pressed={view === current}
          className={cn(
            'px-3 text-sm sm:px-4',
            view !== current &&
              WIDE_ONLY_VIEWS.includes(view) &&
              'max-sm:hidden',
          )}
          onClick={() => {
            onFilter(viewTarget(view, url, userId));
          }}
        >
          {WORK_ORDER_VIEW_LABELS[view]}
        </Button>
      ))}
    </div>
  );
}

function createdSummary({ createdFrom, createdTo }: WorkOrdersUrl): string {
  if (createdFrom !== undefined && createdFrom === createdTo) {
    return `Skapade ${formatDateOnly(createdFrom)}`;
  }
  const from =
    createdFrom === undefined ? '' : ` från ${formatDateOnly(createdFrom)}`;
  const to =
    createdTo === undefined ? '' : ` till och med ${formatDateOnly(createdTo)}`;
  return `Skapade${from}${to}`;
}

function mechanicSummary(
  assignedUserId: string | undefined,
  mechanics: readonly UserSummary[],
): string {
  if (assignedUserId === UNASSIGNED_WORK_ORDERS) {
    return 'Ej tilldelade';
  }
  const mechanic = mechanics.find((user) => user.id === assignedUserId);
  return mechanic === undefined
    ? 'En vald mekaniker'
    : `Mekaniker: ${mechanic.name}`;
}

function filterSummary(
  filter: WorkOrderFilter,
  { url, mechanics }: WorkOrderFiltersProps,
): string {
  switch (filter) {
    case 'booking':
      return 'Kopplade till en bokning';
    case 'status':
      return url.status === undefined || url.status === ALL_WORK_ORDERS
        ? ''
        : `Status: ${workOrderStatus(url.status).label}`;
    case 'mechanic':
      return mechanicSummary(url.assignedUserId, mechanics);
    case 'created':
      return createdSummary(url);
  }
}

function isBackwards({ createdFrom, createdTo }: WorkOrdersUrl): boolean {
  return (
    createdFrom !== undefined &&
    createdTo !== undefined &&
    createdFrom > createdTo
  );
}

function Field({
  id,
  label,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Each choice applies at once, so there is nothing to lose by closing it. */
function FilterPanel({
  count,
  ...props
}: WorkOrderFiltersProps & { readonly count: number }) {
  const { url, userId, mechanics, onFilter } = props;
  const id = useId();

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="secondary" size="lg" className="text-sm">
          <SlidersHorizontalIcon aria-hidden="true" />
          Filter
          {count === 0 ? null : (
            <Badge tone="signal">
              {count}
              <span className="sr-only"> aktiva</span>
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 data-[side=right]:h-dvh data-[side=right]:w-full">
        <SheetHeader className="shrink-0 gap-1 border-b border-border pr-14">
          <SheetTitle className="text-lg">Filter</SheetTitle>
          <SheetDescription>
            Listan ändras direkt när du väljer något.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          <Field id={`${id}-status`} label="Status">
            <Select
              value={url.status ?? ACTIVE_OPTION}
              onValueChange={(value) => {
                onFilter({
                  status:
                    value === ALL_WORK_ORDERS
                      ? ALL_WORK_ORDERS
                      : WORK_ORDER_STATUSES.find((status) => status === value),
                });
              }}
            >
              <SelectTrigger
                id={`${id}-status`}
                className="h-11 w-full"
                aria-label="Filtrera på status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ACTIVE_OPTION}>Aktiva</SelectItem>
                <SelectItem value={ALL_WORK_ORDERS}>Alla statusar</SelectItem>
                {WORK_ORDER_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {workOrderStatus(status).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field id={`${id}-mechanic`} label="Mekaniker">
            <Select
              value={url.assignedUserId ?? EVERY_MECHANIC}
              onValueChange={(value) => {
                onFilter({
                  assignedUserId: value === EVERY_MECHANIC ? undefined : value,
                });
              }}
            >
              <SelectTrigger
                id={`${id}-mechanic`}
                className="h-11 w-full"
                aria-label="Filtrera på mekaniker"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EVERY_MECHANIC}>Alla mekaniker</SelectItem>
                <SelectItem value={UNASSIGNED_WORK_ORDERS}>
                  Ej tilldelade
                </SelectItem>
                {mechanics.map((user) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-sm font-medium">
              Dagen arbetsordern skapades
            </legend>
            <Field id={`${id}-from`} label="Från och med">
              <DatePicker
                id={`${id}-from`}
                value={url.createdFrom ?? null}
                onChange={(value) => {
                  onFilter({ createdFrom: value ?? undefined });
                }}
                optional
              />
            </Field>
            <Field id={`${id}-to`} label="Till och med">
              <DatePicker
                id={`${id}-to`}
                value={url.createdTo ?? null}
                onChange={(value) => {
                  onFilter({ createdTo: value ?? undefined });
                }}
                optional
              />
            </Field>
            {isBackwards(url) ? (
              <p role="alert" className="text-sm text-destructive">
                Den första dagen är efter den sista. Då finns inga arbetsordrar
                att visa.
              </p>
            ) : null}
          </fieldset>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-muted/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={count === 0}
            onClick={() => {
              onFilter(withoutFilters(url, userId));
            }}
          >
            Rensa filter
          </Button>
          <SheetClose asChild>
            <Button type="button" size="lg">
              Visa arbetsordrar
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The quick views, the rest of the filters behind a button that says how many
 * are on, and those filters in words (ADMIN_PANEL_REDESIGN.md §8.1).
 */
export function WorkOrderFilters(props: WorkOrderFiltersProps) {
  const filters = extraFilters(props.url, props.userId);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <QuickViews {...props} />
        <FilterPanel {...props} count={filters.length} />
      </div>
      {filters.length === 0 ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <p className="min-w-0 text-muted-foreground">
            {filters.map((filter) => filterSummary(filter, props)).join(' · ')}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="px-3 text-sm"
            onClick={() => {
              props.onFilter(withoutFilters(props.url, props.userId));
            }}
          >
            <XIcon aria-hidden="true" />
            Rensa filter
          </Button>
        </div>
      )}
    </div>
  );
}
