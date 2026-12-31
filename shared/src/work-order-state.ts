import { ConflictError } from './errors.js';

/**
 * The work-order status state machine — PROJECT_SPEC.md §4.2 and §6.5.
 *
 * A single typed transition map, in `shared/`, rather than `if` statements
 * scattered through the routes: illegal transitions are rejected by the API,
 * not merely hidden in the UI, and the frontend can grey out the buttons that
 * would fail using exactly the same table.
 */

export const WORK_ORDER_STATUSES = [
  'DRAFT',
  'IN_PROGRESS',
  'AWAITING_PARTS',
  'READY_FOR_PICKUP',
  'COMPLETED',
  'CANCELLED',
] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

/** Swedish labels for the interface and for error messages (§9.7). */
export const WORK_ORDER_STATUS_LABELS: Readonly<
  Record<WorkOrderStatus, string>
> = {
  DRAFT: 'Utkast',
  IN_PROGRESS: 'Pågår',
  AWAITING_PARTS: 'Väntar på delar',
  READY_FOR_PICKUP: 'Klar för upphämtning',
  COMPLETED: 'Slutförd',
  CANCELLED: 'Avbruten',
};

/**
 * Every legal move. Four decisions here are deliberate and easy to get wrong
 * later, so they are written down rather than inferred from the table:
 *
 * 1. **`DRAFT` may be completed directly** (§6.5, decision log 2026-12-21).
 *    The workshop writes the order up when the job is already done, so
 *    `IN_PROGRESS` was a compulsory click recording something untrue. Nothing
 *    about completion is relaxed by this: it still deducts stock exactly once
 *    and still requires an out-odometer and at least one line, and those
 *    checks live in `status.service.ts`, not here. `IN_PROGRESS` stays —
 *    `AWAITING_PARTS` and `READY_FOR_PICKUP` are reachable only through it,
 *    and a car genuinely waiting for a part is a real state.
 * 2. `COMPLETED` reverts only to `IN_PROGRESS`, never to `CANCELLED` directly.
 *    Reverting is what writes the compensating `RETURN` stock movements
 *    (B6.6.4); routing a cancellation through `IN_PROGRESS` forces it down
 *    that same path instead of leaving deducted parts unaccounted for.
 * 3. `CANCELLED` is terminal. §4.3 allows deleting only a `DRAFT` work order,
 *    so a cancelled one stays as the historical record it is; reopening means
 *    creating a new order that can reference it.
 * 4. A status cannot transition to itself. It reads as harmless, but it would
 *    let a double-tapped `Slutför` run the completion side effects twice —
 *    guarded by `stockDeducted` (§6.4), but there is no reason to lean on that
 *    guard when the state machine can simply say no.
 */
const TRANSITIONS: Readonly<
  Record<WorkOrderStatus, readonly WorkOrderStatus[]>
> = {
  DRAFT: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['AWAITING_PARTS', 'READY_FOR_PICKUP', 'COMPLETED', 'CANCELLED'],
  AWAITING_PARTS: ['IN_PROGRESS', 'READY_FOR_PICKUP', 'CANCELLED'],
  READY_FOR_PICKUP: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS'],
  CANCELLED: [],
};

/** The statuses reachable from `from`, for the API and for the UI. */
export function allowedTransitions(
  from: WorkOrderStatus,
): readonly WorkOrderStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

/** No move leaves this status. Nothing further can happen to the order. */
export function isTerminalStatus(status: WorkOrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/**
 * The order's content is frozen: lines, description and odometer readings
 * can no longer be written.
 *
 * Deliberately **not** {@link isTerminalStatus}. That answers "can this
 * status move anywhere", which is false for `CANCELLED` but *true* for
 * `COMPLETED` — a completed order can still revert to `IN_PROGRESS`. The
 * backend's line lock (`bumpVersionForLineWrite`'s `status: { notIn }` guard)
 * and its header lock both read {@link LOCKED_WORK_ORDER_STATUSES}, and the
 * screen must match them rather than a same-shaped but differently-meant
 * helper. It lives here so the lock is stated once for both sides instead of
 * being re-derived per component.
 *
 * The internal note is the one exception, by design: it is the workshop's own
 * record of a finished job and is printed on no document.
 */
export const LOCKED_WORK_ORDER_STATUSES: readonly WorkOrderStatus[] = [
  'COMPLETED',
  'CANCELLED',
];

/**
 * "Active work": everything that is neither finished nor abandoned. One list
 * for the order list's own filter and for the dashboard that links to it, so
 * the number and the page behind it cannot disagree.
 */
export const ACTIVE_WORK_ORDER_STATUSES: readonly WorkOrderStatus[] =
  WORK_ORDER_STATUSES.filter(
    (status) => !LOCKED_WORK_ORDER_STATUSES.includes(status),
  );

export function isWorkOrderLocked(status: WorkOrderStatus): boolean {
  return LOCKED_WORK_ORDER_STATUSES.includes(status);
}

/** What a screen offers from a status: one next step, and the rest. */
export type WorkOrderSteps = {
  /** Undefined when every move left is a correction, not progress. */
  readonly next: WorkOrderStatus | undefined;
  readonly others: readonly WorkOrderStatus[];
  readonly canCancel: boolean;
};

/**
 * The usual next step. A draft is completed directly: the workshop writes the
 * order up when the job is done (decision log 2026-12-21).
 */
const NEXT_STEP: Readonly<
  Record<WorkOrderStatus, WorkOrderStatus | undefined>
> = {
  DRAFT: 'COMPLETED',
  IN_PROGRESS: 'READY_FOR_PICKUP',
  AWAITING_PARTS: 'IN_PROGRESS',
  READY_FOR_PICKUP: 'COMPLETED',
  COMPLETED: undefined,
  CANCELLED: undefined,
};

/**
 * Legal, but not offered. `IN_PROGRESS` from a draft would be a click to get
 * past before writing up a finished job (same decision).
 */
const NOT_OFFERED: Readonly<
  Partial<Record<WorkOrderStatus, readonly WorkOrderStatus[]>>
> = { DRAFT: ['IN_PROGRESS'] };

export function workOrderSteps(from: WorkOrderStatus): WorkOrderSteps {
  const transitions = allowedTransitions(from);
  const next = NEXT_STEP[from];
  return {
    next,
    others: transitions.filter(
      (status) =>
        status !== next &&
        status !== 'CANCELLED' &&
        NOT_OFFERED[from]?.includes(status) !== true,
    ),
    canCancel: transitions.includes('CANCELLED'),
  };
}

/**
 * Throws a `ConflictError` when the move is illegal. `409` is the right answer:
 * the request is well-formed, but the order is not in a state that allows it.
 *
 * `details.allowed` lets the client show what it *could* do instead, rather
 * than only that it failed.
 */
export function assertTransition(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
): void {
  if (canTransition(from, to)) {
    return;
  }

  const fromLabel = WORK_ORDER_STATUS_LABELS[from];
  const toLabel = WORK_ORDER_STATUS_LABELS[to];

  throw new ConflictError(
    `Det går inte att ändra status från ${fromLabel} till ${toLabel}.`,
    { details: { from, to, allowed: allowedTransitions(from) } },
  );
}
