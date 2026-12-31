'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CalendarDaysIcon, PlusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  addStockholmDays,
  stockholmDate,
  stockholmWallClockToUtc,
  type BookingWithRelations,
} from 'shared';
import { NewBookingSheet } from '@/components/admin/booking/new-booking-sheet';
import { RequestSheet } from '@/components/admin/booking/request-sheet';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { PageHeader } from '@/components/admin/page-header';
import { QueryError } from '@/components/admin/query-error';
import { TableSkeleton } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { bookingsTab, type CalendarView } from '@/lib/admin/admin-urls';
import {
  calendarRangeForDay,
  calendarRangeForSevenDays,
  calendarRangeForWeek,
  type CalendarRange,
} from '@/lib/admin/calendar';
import { useBookingFocus } from '@/lib/admin/use-booking-focus';
import { useMatchMedia } from '@/lib/admin/use-match-media';
import { useNow } from '@/lib/admin/use-now';
import { usePlanningUrl } from '@/lib/admin/use-planning-url';
import {
  prefetchCalendar,
  useBookingRequests,
  useCalendar,
  useUpdateBooking,
} from '@/lib/api/bookings';
import { useUserRoster } from '@/lib/api/users';
import { BookingRequestInbox } from './booking-request-inbox';
import type { BookingDrop } from './calendar-grid';
import { CalendarSection } from './calendar-section';
import { CalendarToolbar } from './calendar-toolbar';
import { OpenBooking } from './open-booking';
import { rangeLabel } from './range-label';

/** Below Tailwind's `md`, where the rest of the admin panel goes compact. */
const PHONE = '(max-width: 767px)';

const RANGES: Readonly<Record<CalendarView, (date: string) => CalendarRange>> =
  {
    dag: calendarRangeForDay,
    vecka: calendarRangeForWeek,
    lista: calendarRangeForSevenDays,
  };

/**
 * `Planering`: the calendar and the inbox, as two sections, with one booking,
 * one request or the booking form open beside them (F13.5, F13.6).
 *
 * What is shown is what the address says; see {@link usePlanningUrl}.
 */
export function PlanningPage() {
  const { url, change, open, close } = usePlanningUrl();
  const isPhone = useMatchMedia(PHONE);
  const now = useNow();
  const today = stockholmDate(now);
  const queryClient = useQueryClient();
  const roster = useUserRoster();
  const pendingRequests = useBookingRequests({ status: 'PENDING', limit: 1 });
  const updateBooking = useUpdateBooking();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const tab = bookingsTab(url, isPhone);
  // The view to come back to from the inbox.
  const [chosenView, setChosenView] = useState<CalendarView>();
  const isInbox = tab === 'forfragningar';
  const view =
    tab === 'forfragningar'
      ? (chosenView ?? (isPhone ? 'lista' : 'vecka'))
      : tab;
  const date = url.date ?? today;
  const mechanicId = url.assignedUserId ?? null;
  const range = RANGES[view](date);
  const calendar = useCalendar(
    { from: range.from, to: range.to },
    { enabled: !isInbox },
  );
  const bookings = calendar.data?.data;
  const unhandled = pendingRequests.data?.unhandledCount ?? 0;

  const isSomethingOpen =
    url.bookingId !== undefined || url.requestId !== undefined || url.ny;
  const focusBooking = useBookingFocus({
    isSettled:
      !isSomethingOpen &&
      (isInbox || (bookings !== undefined && !calendar.isFetching)),
    fallback: headingRef,
    onHidden: (bookingId) => {
      change({ bookingId });
    },
  });

  // The periods one step away, so that stepping to them shows them at once.
  useEffect(() => {
    if (isInbox) {
      return;
    }
    const step = view === 'dag' ? 1 : 7;
    for (const days of [step, -step]) {
      const { from, to } = RANGES[view](addStockholmDays(date, days));
      void prefetchCalendar(queryClient, { from, to });
    }
  }, [date, isInbox, queryClient, view]);

  function openBooking(booking: BookingWithRelations): void {
    // With the period spelled out, so that a reload finds the booking in it.
    open({ vy: view, date, bookingId: booking.id });
  }

  /** Shows a booking just saved: here if it is here, otherwise on its day. */
  function showBooking(booking: BookingWithRelations): void {
    focusBooking(booking.id);
    const day = stockholmDate(new Date(booking.startsAt));
    const isFilteredOut =
      mechanicId !== null &&
      booking.assignedUserId !== null &&
      booking.assignedUserId !== mechanicId;
    if (
      !isInbox &&
      !isFilteredOut &&
      range.days.some((shown) => shown === day)
    ) {
      close();
      return;
    }
    change({
      vy: isInbox ? chosenView : url.vy,
      status: undefined,
      date: day,
      ...(isFilteredOut ? { assignedUserId: undefined } : {}),
    });
  }

  function moveBooking({
    bookingId,
    day,
    startTime,
    mechanicId: to,
  }: BookingDrop) {
    const booking = bookings?.find((candidate) => candidate.id === bookingId);
    if (booking === undefined) {
      return;
    }
    const startsAt = stockholmWallClockToUtc(`${day}T${startTime}`);
    const movedMs = startsAt.getTime() - new Date(booking.startsAt).getTime();
    const isReassigned = to !== undefined && to !== booking.assignedUserId;
    if (movedMs === 0 && !isReassigned) {
      return;
    }
    updateBooking.mutate(
      {
        id: bookingId,
        input: {
          ...(movedMs === 0
            ? {}
            : {
                startsAt: startsAt.toISOString(),
                endsAt: new Date(
                  new Date(booking.endsAt).getTime() + movedMs,
                ).toISOString(),
              }),
          ...(isReassigned ? { assignedUserId: to } : {}),
        },
      },
      {
        onSuccess: () => {
          notifySuccess(
            movedMs === 0 ? 'Bokningen är tilldelad.' : 'Bokningen är flyttad.',
          );
        },
        // The booking is back where it was; the message says why (§6.2).
        onError: notifyError,
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[
          { label: 'Admin', href: '/admin' },
          { label: 'Planering' },
        ]}
        icon={CalendarDaysIcon}
        accent="blue"
        title="Planering"
        description="Bekräfta förfrågningar och planera verkstadens tid."
        actions={
          // In the header, so it is also there while the inbox is being read.
          <Button
            type="button"
            size="lg"
            onClick={() => {
              open({ ny: true });
            }}
          >
            <PlusIcon aria-hidden="true" />
            Ny bokning
          </Button>
        }
      />

      <Tabs
        value={isInbox ? 'forfragningar' : 'kalender'}
        onValueChange={(section) => {
          change(
            section === 'forfragningar'
              ? { vy: 'forfragningar' }
              : { vy: chosenView, status: undefined },
          );
        }}
        className="gap-4"
      >
        <TabsList className="h-auto! max-sm:w-full">
          <TabsTrigger value="kalender" className="min-h-11 px-4">
            Kalender
          </TabsTrigger>
          <TabsTrigger value="forfragningar" className="min-h-11 px-4">
            Förfrågningar{unhandled === 0 ? '' : ` (${String(unhandled)})`}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="kalender" className="flex min-w-0 flex-col gap-4">
          <CalendarToolbar
            view={view}
            onViewChange={(next) => {
              setChosenView(next);
              change({ vy: next });
            }}
            date={date}
            today={today}
            onDateChange={(next) => {
              // The view is written too: a date alone would mean its day.
              change({ vy: view, date: next });
            }}
            mechanics={roster.data?.data ?? []}
            mechanicId={mechanicId}
            onMechanicChange={(next) => {
              change({ assignedUserId: next ?? undefined });
            }}
          />
          <h2
            ref={headingRef}
            tabIndex={-1}
            aria-live="polite"
            className="font-heading text-lg font-medium outline-none"
          >
            {rangeLabel(range.days)}
          </h2>
          {calendar.error === null ? null : (
            <QueryError
              error={calendar.error}
              fallback="Kalendern kunde inte visas."
              onRetry={() => {
                void calendar.refetch();
              }}
              className="rounded-soft bg-card py-6 ring-1 ring-border"
            />
          )}
          {/* After a failed refresh the last answer stays, under the message. */}
          {bookings !== undefined && !roster.isPending ? (
            <CalendarSection
              key={`${view} ${range.from}`}
              view={view}
              days={range.days}
              bookings={bookings}
              roster={roster.data?.data ?? []}
              mechanicId={mechanicId}
              now={now}
              today={today}
              onOpen={openBooking}
              onDrop={moveBooking}
              onDayOpen={(day) => {
                setChosenView('dag');
                change({ vy: 'dag', date: day });
              }}
            />
          ) : calendar.error === null ? (
            <TableSkeleton rows={8} columns={4} />
          ) : null}
        </TabsContent>

        <TabsContent
          value="forfragningar"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-lg font-medium outline-none"
          >
            Bokningsförfrågningar
          </h2>
          <BookingRequestInbox
            key={url.status}
            filter={url.status ?? 'PENDING'}
            onFilterChange={(status) => {
              change({ status });
            }}
            onOpen={(request) => {
              open({ requestId: request.id });
            }}
          />
        </TabsContent>
      </Tabs>

      {url.ny ? (
        <NewBookingSheet
          key={`${url.customerId ?? ''} ${url.vehicleId ?? ''}`}
          customerId={url.customerId}
          vehicleId={url.vehicleId}
          initialDate={date}
          initialMechanicId={url.assignedUserId}
          onClose={close}
          onSaved={showBooking}
        />
      ) : url.requestId !== undefined ? (
        <RequestSheet
          key={url.requestId}
          requestId={url.requestId}
          onClose={close}
          onConfirmed={showBooking}
          onRejected={() => {
            focusBooking(null);
            close();
          }}
        />
      ) : url.bookingId !== undefined && !isInbox ? (
        <OpenBooking
          bookingId={url.bookingId}
          bookings={bookings}
          onClose={() => {
            focusBooking(url.bookingId ?? null);
            close();
          }}
          onSaved={showBooking}
        />
      ) : null}
    </div>
  );
}
