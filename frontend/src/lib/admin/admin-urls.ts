import {
  bookingRequestStatusSchema,
  idSchema,
  isoDateSchema,
  workOrderStatusSchema,
  type Booking,
  type BookingRequestStatus,
  type UserRole,
  type WorkOrderStatus,
} from 'shared';
import type { z } from 'zod';
import { firstSearchParam, type AdminSearchParams } from './search-params';

/**
 * The admin panel's URL vocabulary (ADMIN_PANEL_REDESIGN.md §12.2): the one
 * place that writes and reads these parameters. A value that is not understood
 * is ignored, never an error — a link may be old, or typed by hand.
 *
 * Plain functions in a module without `'use client'`, because server
 * components read the parameters and an export of a client module is only a
 * reference there.
 */

const BOOKINGS_PATH = '/admin/bokningar';
const WORK_ORDERS_PATH = '/admin/arbetsordrar';

function readParam<Schema extends z.ZodType>(
  params: AdminSearchParams,
  key: string,
  schema: Schema,
): z.output<Schema> | undefined {
  const parsed = schema.safeParse(firstSearchParam(params, key));
  return parsed.success ? parsed.data : undefined;
}

function toSearch(
  values: Readonly<Record<string, string | null | undefined>>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return query === '' ? '' : `?${query}`;
}

// --- Planering ---------------------------------------------------------------

export const BOOKINGS_TABS = ['vecka', 'dag', 'forfragningar'] as const;
export type BookingsTab = (typeof BOOKINGS_TABS)[number];

export interface BookingsUrl {
  readonly tab: BookingsTab;
  /** `vy` named a view, so a phone must not replace it with its own default. */
  readonly tabWasRequested: boolean;
  readonly date: string;
  readonly status: BookingRequestStatus | undefined;
  /** The request to open on arrival. */
  readonly requestId: string | undefined;
}

export function parseBookingsUrl(
  params: AdminSearchParams,
  today: string,
): BookingsUrl {
  const vy = firstSearchParam(params, 'vy');
  const requested = BOOKINGS_TABS.find((tab) => tab === vy);
  const date = readParam(params, 'date', isoDateSchema);
  return {
    // A date on its own is a link to that day, not to its whole week.
    tab: requested ?? (date === undefined ? 'vecka' : 'dag'),
    tabWasRequested: requested !== undefined,
    date: date ?? today,
    status: readParam(params, 'status', bookingRequestStatusSchema),
    requestId: readParam(params, 'requestId', idSchema),
  };
}

export function bookingsHref(
  target: {
    readonly vy?: BookingsTab;
    readonly date?: string;
    readonly status?: BookingRequestStatus;
    readonly requestId?: string;
  } = {},
): string {
  return `${BOOKINGS_PATH}${toSearch(target)}`;
}

export function bookingRequestHref(requestId: string): string {
  return bookingsHref({ vy: 'forfragningar', status: 'PENDING', requestId });
}

/**
 * A booking whose work has begun opens its work orders. There can be several,
 * so the link is to the filtered list (§5.3).
 */
export function bookingHref(
  booking: Pick<Booking, 'id' | 'status'>,
  date: string,
): string {
  const page =
    booking.status === 'IN_PROGRESS' || booking.status === 'DONE'
      ? workOrdersHref({ bookingId: booking.id })
      : bookingsHref({ date });
  return `${page}#booking-${booking.id}`;
}

// --- Arbetsordrar ------------------------------------------------------------

export interface WorkOrdersUrl {
  /** Absent means active work, the page's own default. */
  readonly status: WorkOrderStatus | undefined;
  /** A user's id, or `unassigned`. */
  readonly assignedUserId: string | undefined;
  readonly bookingId: string | undefined;
}

export function parseWorkOrdersUrl(params: AdminSearchParams): WorkOrdersUrl {
  return {
    status: readParam(params, 'status', workOrderStatusSchema),
    assignedUserId: readParam(params, 'assignedUserId', idSchema),
    bookingId: readParam(params, 'bookingId', idSchema),
  };
}

export function workOrdersHref(
  target: {
    readonly status?: WorkOrderStatus;
    readonly assignedUserId?: string;
    readonly bookingId?: string;
  } = {},
): string {
  return `${WORK_ORDERS_PATH}${toSearch(target)}`;
}

// --- Idag --------------------------------------------------------------------

export const DASHBOARD_VIEWS = ['mina', 'verkstaden'] as const;
export type DashboardView = (typeof DASHBOARD_VIEWS)[number];

export interface DashboardUrl {
  readonly view: DashboardView;
  /** `null` is today, resolved by the server in Stockholm time. */
  readonly date: string | null;
}

/** What is shown first. Not a permission: both roles may choose either view. */
export function defaultDashboardView(role: UserRole): DashboardView {
  return role === 'MECHANIC' ? 'mina' : 'verkstaden';
}

export function parseDashboardUrl(
  params: AdminSearchParams,
  role: UserRole,
): DashboardUrl {
  const vy = firstSearchParam(params, 'vy');
  return {
    view:
      DASHBOARD_VIEWS.find((view) => view === vy) ?? defaultDashboardView(role),
    date: readParam(params, 'date', isoDateSchema) ?? null,
  };
}

/** Leaves the defaults out, so a plain `/admin` stays plain. */
export function dashboardSearch(url: DashboardUrl, role: UserRole): string {
  return toSearch({
    vy: url.view === defaultDashboardView(role) ? null : url.view,
    date: url.date,
  });
}
