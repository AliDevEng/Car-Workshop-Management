import type { Prisma } from '../../generated/prisma/client.js';
import type { Database } from '../../lib/prisma.js';

/**
 * The audit rows that belong to one work order (F13.1.6).
 *
 * `ipHash` is not selected at all, so nothing further up can leak it.
 */
const activityFields = {
  id: true,
  action: true,
  user: { select: { id: true, name: true, role: true } },
  beforeJson: true,
  afterJson: true,
  at: true,
} as const;

export type ActivityRecord = Prisma.AuditLogGetPayload<{
  select: typeof activityFields;
}>;

/** The order's own row and the window its audit rows can be found in. */
export type ActivitySubject = {
  readonly id: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export function findActivitySubject(
  db: Database,
  workOrderId: string,
): Promise<ActivitySubject | null> {
  return db.workOrder.findUnique({
    where: { id: workOrderId },
    select: { id: true, createdAt: true, updatedAt: true },
  });
}

/** Wide enough for the write and its audit row to be stamped apart. */
const WINDOW_MARGIN_MS = 60_000;

/**
 * Every line the order has or has had.
 *
 * A line's audit rows name the line, not the order, and a removed line is no
 * longer there to ask. The row written when it was removed names both. Every
 * line write also touches the order, so that row was written between the
 * order's creation and its last update; the bounds keep the search to that
 * part of the log.
 */
async function findLineIds(
  db: Database,
  subject: ActivitySubject,
): Promise<string[]> {
  const [current, removed] = await Promise.all([
    db.workOrderLine.findMany({
      where: { workOrderId: subject.id },
      select: { id: true },
    }),
    db.auditLog.findMany({
      where: {
        entityType: 'WorkOrderLine',
        action: 'work_order_line.deleted',
        beforeJson: { path: ['workOrderId'], equals: subject.id },
        at: {
          gte: new Date(subject.createdAt.getTime() - WINDOW_MARGIN_MS),
          lte: new Date(subject.updatedAt.getTime() + WINDOW_MARGIN_MS),
        },
      },
      select: { entityId: true },
    }),
  ]);
  return [
    ...current.map((line) => line.id),
    ...removed.map((entry) => entry.entityId),
  ];
}

/** Newest first; the cursor is a position, as in `findWorkOrderPage`. */
export async function listActivityRecords(
  db: Database,
  subject: ActivitySubject,
  actions: readonly string[],
  options: { readonly limit: number; readonly cursor?: string | undefined },
): Promise<{ page: ActivityRecord[]; nextCursor: string | null }> {
  const lineIds = await findLineIds(db, subject);
  const rows = await db.auditLog.findMany({
    where: {
      OR: [
        { entityType: 'WorkOrder', entityId: subject.id },
        { entityType: 'WorkOrderLine', entityId: { in: lineIds } },
      ],
      action: { in: [...actions] },
      ...(options.cursor === undefined ? {} : { id: { lt: options.cursor } }),
    },
    select: activityFields,
    orderBy: { id: 'desc' },
    take: options.limit + 1,
  });

  const page = rows.slice(0, options.limit);
  const nextCursor =
    rows.length > options.limit ? (page.at(-1)?.id ?? null) : null;
  return { page, nextCursor };
}
