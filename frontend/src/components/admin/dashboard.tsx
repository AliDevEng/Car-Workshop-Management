'use client';

import { PlusIcon, RefreshCwIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { stockholmDate } from 'shared';
import { useCurrentUser } from '@/components/admin/current-user';
import { ErrorState } from '@/components/admin/states';
import { DatePicker } from '@/components/form/date-picker';
import { Button } from '@/components/ui/button';
import {
  bookingsHref,
  dashboardSearch,
  parseDashboardUrl,
  type DashboardUrl,
} from '@/lib/admin/admin-urls';
import { ApiError } from '@/lib/api';
import { useDashboard } from '@/lib/api/dashboard';
import { formatWeekdayDate } from '@/lib/format/date';
import { formatFirstName } from '@/lib/format/person-name';
import { DashboardActiveWork } from './dashboard/active-work';
import { DashboardAttention } from './dashboard/attention';
import { DashboardFollowUp } from './dashboard/follow-up';
import { DashboardSchedule } from './dashboard/schedule';
import { DashboardSummary } from './dashboard/summary';
import { DashboardViewSwitch } from './dashboard/view-switch';
import { PageHeader } from './page-header';

function dashboardError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : ApiError.invalidResponse('Dashboarden kunde inte visas.');
}

export function DashboardOverview() {
  // Greeting and default view only. Permissions stay with the server.
  const user = useCurrentUser();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  /*
   * The address bar is the state: a reload, Back and a shared link all show
   * the same day and view, and there is no second copy to fall out of step.
   */
  const url = parseDashboardUrl(Object.fromEntries(searchParams), user.role);

  const dashboardQuery = useDashboard(
    url.date,
    url.view === 'mina' ? user.id : null,
  );
  const { data } = dashboardQuery;
  const error =
    dashboardQuery.error === null ? null : dashboardError(dashboardQuery.error);

  function show(next: Partial<DashboardUrl>): void {
    // Shallow, as on the planning page: the server has nothing new to render.
    const search = dashboardSearch({ ...url, ...next }, user.role);
    window.history.replaceState(null, '', `${pathname}${search}`);
  }

  function retry(): void {
    void dashboardQuery.refetch();
  }

  const today = stockholmDate(new Date());
  const date = data?.date ?? url.date;
  const isToday = date === null || date === today;
  const heading =
    date === null
      ? 'Idag'
      : `${isToday ? 'Idag · ' : ''}${formatWeekdayDate(date)}`;
  const greetingName = formatFirstName(user.name);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        /*
         * No breadcrumb. "Admin / Översikt" above the panel's own front page
         * is a navigation step to nowhere (ADMIN_PANEL_REDESIGN.md §4.2).
         */
        {...(greetingName === '' ? {} : { eyebrow: `Hej ${greetingName}!` })}
        title={heading}
        description="Bokningarna gäller den valda dagen. Köerna och arbetsordrarna visar läget just nu."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={url.date === null}
              onClick={() => {
                show({ date: null });
              }}
            >
              Idag
            </Button>
            <label className="sr-only" htmlFor="dashboard-date">
              Välj datum
            </label>
            <DatePicker
              id="dashboard-date"
              value={date}
              className="w-[210px]"
              onChange={(nextDate) => {
                show({ date: nextDate === today ? null : nextDate });
              }}
              disablePast={false}
            />
            <Button
              type="button"
              variant="secondary"
              size="icon-lg"
              onClick={retry}
              isPending={dashboardQuery.isFetching}
            >
              <RefreshCwIcon aria-hidden="true" />
              <span className="sr-only">Uppdatera dashboard</span>
            </Button>
            {/*
             * The warm principal action (§10.1): the booking form itself, on
             * the planning page where the day's availability also is.
             */}
            <Button asChild size="lg">
              <Link href={bookingsHref({ ny: true })}>
                <PlusIcon aria-hidden="true" />
                Ny bokning
              </Link>
            </Button>
          </div>
        }
      />

      <DashboardViewSwitch
        view={url.view}
        onChange={(view) => {
          show({ view });
        }}
      />

      {error === null ? null : (
        <ErrorState
          message={error.message}
          onRetry={retry}
          className="rounded-soft bg-card py-6 ring-1 ring-border"
          {...(error.requestId === undefined
            ? {}
            : { requestId: error.requestId })}
        />
      )}

      {/* One request answers the whole page, so it also fails as one. After a
          failed refresh the last answer stays, under the message above. */}
      {error !== null && data === undefined ? null : (
        <>
          <DashboardSummary data={data} />

          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <DashboardSchedule data={data} view={url.view} userId={user.id} />
              <DashboardActiveWork
                data={data}
                view={url.view}
                userId={user.id}
              />
            </div>
            <DashboardAttention data={data} />
          </div>

          <DashboardFollowUp data={data} />
        </>
      )}
    </div>
  );
}
