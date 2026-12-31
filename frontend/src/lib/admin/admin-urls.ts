import {
  bookingRequestStatusSchema,
  idSchema,
  isoDateSchema,
  workOrderStatusSchema,
  type Booking,
  type UserRole,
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

/** A form for something new, opened from the address of the page it is on. */
export interface NewRecordUrl {
  readonly ny: boolean;
  /** The records it starts from. The form reads them from the server. */
  readonly customerId: string | undefined;
  readonly vehicleId: string | undefined;
}

export const NO_NEW_RECORD: NewRecordUrl = {
  ny: false,
  customerId: undefined,
  vehicleId: undefined,
};

function parseNewRecord(params: AdminSearchParams): NewRecordUrl {
  return {
    ny: firstSearchParam(params, 'ny') === '1',
    customerId: readParam(params, 'customerId', idSchema),
    vehicleId: readParam(params, 'vehicleId', idSchema),
  };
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

export interface BookingsUrl extends NewRecordUrl {
  /** `undefined` until somebody chooses: the default depends on the width. */
  readonly vy: BookingsTab | undefined;
  readonly date: string | undefined;
  /** One mechanic's bookings. The unassigned are shown whatever it says. */
  readonly assignedUserId: string | undefined;
  readonly status: RequestFilter | undefined;
  /** At most one of these, or the booking form, is open. */
  readonly bookingId: string | undefined;
  readonly requestId: string | undefined;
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
    ...parseNewRecord(params),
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

/** Every status at once, spelled out because an absent one means active work. */
export const ALL_WORK_ORDERS = 'ALL';
const workOrdersStatusSchema = z.union([
  workOrderStatusSchema,
  z.literal(ALL_WORK_ORDERS),
]);

export interface WorkOrdersUrl extends NewRecordUrl {
  /** Absent means active work, the page's own default. */
  readonly status: z.infer<typeof workOrdersStatusSchema> | undefined;
  /** A user's id, or `unassigned`. */
  readonly assignedUserId: string | undefined;
  /** The days the orders were created, both included. */
  readonly createdFrom: string | undefined;
  readonly createdTo: string | undefined;
  /** Shows one booking's orders. The other filters then do not apply. */
  readonly bookingId: string | undefined;
  /**
   * Where each page after the first begins, in order. The whole way here and
   * not only the last step, so that the page before can be shown again after a
   * reload.
   */
  readonly cursors: readonly string[];
}

const cursorsSchema = z
  .string()
  .transform((value) => value.split(','))
  .pipe(z.array(idSchema));

export function parseWorkOrdersUrl(params: AdminSearchParams): WorkOrdersUrl {
  return {
    status: readParam(params, 'status', workOrdersStatusSchema),
    assignedUserId: readParam(params, 'assignedUserId', idSchema),
    createdFrom: readParam(params, 'createdFrom', isoDateSchema),
    createdTo: readParam(params, 'createdTo', isoDateSchema),
    bookingId: readParam(params, 'bookingId', idSchema),
    cursors: readParam(params, 'cursor', cursorsSchema) ?? [],
    ...parseNewRecord(params),
  };
}

export function workOrdersSearch({
  cursors = [],
  ny = false,
  ...filters
}: Partial<WorkOrdersUrl>): string {
  return toSearch({
    ...filters,
    ny: ny ? '1' : null,
    cursor: cursors.length === 0 ? null : cursors.join(','),
  });
}

export function workOrdersHref(target: Partial<WorkOrdersUrl> = {}): string {
  return `${WORK_ORDERS_PATH}${workOrdersSearch(target)}`;
}

/** The list as it was, from the search that was remembered. */
export function workOrdersReturnHref(search: string): string {
  return workOrdersHref({
    ...parseWorkOrdersUrl(Object.fromEntries(new URLSearchParams(search))),
    ...NO_NEW_RECORD,
  });
}

export const WORK_ORDER_TABS = ['arbete', 'dokument', 'historik'] as const;
export type WorkOrderTab = (typeof WORK_ORDER_TABS)[number];

export function parseWorkOrderTab(params: AdminSearchParams): WorkOrderTab {
  const flik = firstSearchParam(params, 'flik');
  return WORK_ORDER_TABS.find((tab) => tab === flik) ?? 'arbete';
}

export function workOrderTabSearch(tab: WorkOrderTab): string {
  return toSearch({ flik: tab === 'arbete' ? null : tab });
}

/** One order, on the tab that holds what is being linked to. */
export function workOrderHref(
  id: string,
  tab: WorkOrderTab = 'arbete',
): string {
  return `${WORK_ORDERS_PATH}/${id}${workOrderTabSearch(tab)}`;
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
