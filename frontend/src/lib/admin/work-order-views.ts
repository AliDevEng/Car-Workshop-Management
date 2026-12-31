import { ACTIVE_WORK_ORDERS, type WorkOrderStatusFilter } from 'shared';
import type { WorkOrderListParams } from '@/lib/api/work-orders';
import { ALL_WORK_ORDERS, type WorkOrdersUrl } from './admin-urls';

/**
 * What the order list's address means: which quick view it is, which filters it
 * adds to that view, and what to ask the server for (ADMIN_PANEL_REDESIGN.md
 * §8.1).
 */

export const WORK_ORDER_VIEWS = [
  'aktiva',
  'mina',
  'vantar',
  'klara',
  'alla',
] as const;
export type WorkOrderView = (typeof WORK_ORDER_VIEWS)[number];

export const WORK_ORDER_VIEW_LABELS: Readonly<Record<WorkOrderView, string>> = {
  aktiva: 'Aktiva',
  mina: 'Mina',
  vantar: 'Väntar på delar',
  klara: 'Klara för hämtning',
  alla: 'Alla',
};

/** The status each view stands for, as the address spells it. */
const VIEW_STATUS: Readonly<Record<WorkOrderView, WorkOrdersUrl['status']>> = {
  aktiva: undefined,
  mina: undefined,
  vantar: 'AWAITING_PARTS',
  klara: 'READY_FOR_PICKUP',
  alla: ALL_WORK_ORDERS,
};

/** Null when the status has no view of its own, or one booking is shown. */
export function activeView(
  url: WorkOrdersUrl,
  userId: string,
): WorkOrderView | null {
  if (url.bookingId !== undefined) {
    return null;
  }
  if (url.status === undefined && url.assignedUserId === userId) {
    return 'mina';
  }
  return (
    WORK_ORDER_VIEWS.find(
      (view) => view !== 'mina' && VIEW_STATUS[view] === url.status,
    ) ?? null
  );
}

/**
 * What choosing a view changes. Filters added in the panel stay, but `Mina` is
 * itself a mechanic: leaving it lets go of the mechanic again.
 */
export function viewTarget(
  view: WorkOrderView,
  url: WorkOrdersUrl,
  userId: string,
): Pick<WorkOrdersUrl, 'status' | 'assignedUserId'> {
  const status = VIEW_STATUS[view];
  if (view === 'mina') {
    return { status, assignedUserId: userId };
  }
  return {
    status,
    assignedUserId:
      activeView(url, userId) === 'mina' ? undefined : url.assignedUserId,
  };
}

/** The pressed view with nothing added to it, or active work. */
export function withoutFilters(
  url: WorkOrdersUrl,
  userId: string,
): Partial<WorkOrdersUrl> {
  const view = activeView(url, userId) ?? 'aktiva';
  return {
    status: VIEW_STATUS[view],
    assignedUserId: view === 'mina' ? userId : undefined,
    createdFrom: undefined,
    createdTo: undefined,
  };
}

export type WorkOrderFilter = 'booking' | 'status' | 'mechanic' | 'created';

/** The filters the pressed view does not already say. */
export function extraFilters(
  url: WorkOrdersUrl,
  userId: string,
): readonly WorkOrderFilter[] {
  if (url.bookingId !== undefined) {
    return ['booking'];
  }
  const view = activeView(url, userId);
  const filters: WorkOrderFilter[] = [];
  if (view === null) {
    filters.push('status');
  }
  if (url.assignedUserId !== undefined && view !== 'mina') {
    filters.push('mechanic');
  }
  if (url.createdFrom !== undefined || url.createdTo !== undefined) {
    filters.push('created');
  }
  return filters;
}

function statusParam(
  status: WorkOrdersUrl['status'],
): WorkOrderStatusFilter | undefined {
  if (status === undefined) {
    return ACTIVE_WORK_ORDERS;
  }
  return status === ALL_WORK_ORDERS ? undefined : status;
}

function present<Value>(
  key: keyof WorkOrderListParams,
  value: Value | undefined,
): Readonly<Record<string, Value>> {
  return value === undefined ? {} : { [key]: value };
}

export function workOrderListParams(
  url: WorkOrdersUrl,
  limit: number,
): WorkOrderListParams {
  const page = { limit, ...present('cursor', url.cursors.at(-1)) };
  if (url.bookingId !== undefined) {
    // A booking's own orders, whatever has become of them since.
    return { ...page, bookingId: url.bookingId };
  }
  return {
    ...page,
    ...present('status', statusParam(url.status)),
    ...present('assignedUserId', url.assignedUserId),
    ...present('createdFrom', url.createdFrom),
    ...present('createdTo', url.createdTo),
  };
}
