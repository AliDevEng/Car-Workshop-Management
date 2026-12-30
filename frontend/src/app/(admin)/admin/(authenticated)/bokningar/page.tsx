import { stockholmDate } from 'shared';
import { BookingsCalendarPage } from '@/components/admin/bookings-calendar-page';
import { parseBookingsUrl } from '@/lib/admin/admin-urls';
import type { AdminSearchParams } from '@/lib/admin/search-params';

/**
 * F8 — calendar and booking requests. The server component only resolves the
 * starting point from the URL (so a link like the dashboard's
 * `?date=...#booking-{id}` or `?vy=forfragningar` lands in the right place);
 * everything interactive lives in the client component (F8.3–F8.5 need
 * TanStack Query, drag-and-drop and the calendar's own client state).
 */
export default async function BookingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<AdminSearchParams>;
}) {
  const url = parseBookingsUrl(await searchParams, stockholmDate(new Date()));

  return (
    <BookingsCalendarPage
      initialTab={url.tab}
      // Whether the *user* chose a view, so the client may fall back to the
      // day view on a phone without overriding an explicit `?vy=vecka`.
      tabWasRequested={url.tabWasRequested}
      initialDate={url.date}
      {...(url.status === undefined ? {} : { initialStatus: url.status })}
      {...(url.requestId === undefined
        ? {}
        : { initialRequestId: url.requestId })}
    />
  );
}
