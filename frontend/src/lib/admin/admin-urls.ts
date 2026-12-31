import {
  bookingRequestStatusSchema,
  idSchema,
  isoDateSchema,
  workOrderStatusSchema,
  type Booking,
  type UserRole,
  type WorkOrderStatus,
} from 'shared';
import { z } from 'zod';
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

/** How the calendar is shown. The inbox is a section of its own beside it. */
export const CALENDAR_VIEWS = ['dag', 'vecka', 'lista'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export const BOOKINGS_TABS = [...CALENDAR_VIEWS, 'forfragningar'] as const;
export type BookingsTab = (typeof BOOKINGS_TABS)[number];

/** Every status at once, spelled out because an absent one means `PENDING`. */
export const ALL_REQUEST_STATUSES = 'ALL';
const requestFilterSchema = z.union([
  bookingRequestStatusSchema,
  z.literal(ALL_REQUEST_STATUSES),
]);
export type RequestFilter = z.infer<typeof requestFilterSchema>;

export interface BookingsUrl {
  /** `undefined` until somebody chooses: the default depends on the width. */
  readonly vy: BookingsTab | undefined;
  readonly date: string | undefined;
  /** One mechanic's bookings. The unassigned are shown whatever it says. */
  readonly assignedUserId: string | undefined;
  readonly status: RequestFilter | undefined;
  /** At most one of these three is open. */
  readonly bookingId: string | undefined;
  readonly requestId: string | undefined;
  /** The booking form, and the records it was opened from. */
  readonly ny: boolean;
  readonly customerId: string | undefined;
  readonly vehicleId: string | undefined;
}

export function parseBookingsUrl(params: AdminSearchParams): BookingsUrl {
  const vy = firstSearchParam(params, 'vy');
  return {
    vy: BOOKINGS_TABS.find((tab) => tab === vy),
    date: readParam(params, 'date', isoDateSchema),
    assignedUserId: readParam(params, 'assignedUserId', idSchema),
    status: readParam(params, 'status', requestFilterSchema),
    bookingId: readParam(params, 'bookingId', idSchema),
    requestId: readParam(params, 'requestId', idSchema),
    ny: firstSearchParam(params, 'ny') === '1',
    customerId: readParam(params, 'customerId', idSchema),
    vehicleId: readParam(params, 'vehicleId', idSchema),
  };
}

/**
 * The view an address means. A phone shows the list unless a view was asked
 * for: seven columns do not fit there. Otherwise a date on its own is a link to
 * that day, and nothing at all is this week.
 */
export function bookingsTab(
  url: Pick<BookingsUrl, 'vy' | 'date'>,
  isPhone: boolean,
): BookingsTab {
  if (url.vy !== undefined) {
    return url.vy;
  }
  if (isPhone) {
    return 'lista';
  }
  return url.date === undefined ? 'vecka' : 'dag';
}

export function bookingsHref(target: Partial<BookingsUrl> = {}): string {
  return `${BOOKINGS_PATH}${bookingsSearch(target)}`;
}

export function bookingsSearch(target: Partial<BookingsUrl>): string {
  return toSearch({ ...target, ny: target.ny === true ? '1' : null });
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
