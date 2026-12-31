import {
  NotFoundError,
  WORK_ORDER_ACTIVITY_FIELDS,
  WORK_ORDER_LINE_ACTIVITY_FIELDS,
  shortTextSchema,
  workOrderStatusSchema,
  type WorkOrderActivityEntry,
  type WorkOrderActivityResponse,
} from 'shared';
import { z } from 'zod';
import type { Database } from '../../lib/prisma.js';
import { toIsoDateTime } from '../../lib/dto-dates.js';
import {
  findActivitySubject,
  listActivityRecords,
  type ActivityRecord,
} from './activity.repository.js';

/**
 * One work order's history, for everybody who can open the order (§6.5,
 * F13.1.6).
 *
 * The audit log is the source, but nothing in it is passed on as it is: each
 * action has its own translation into a small entry, and an action without one
 * is not read. Rows written by an older version may lack a field, so the
 * stored values are only ever compared or validated, never assumed.
 */

const snapshotSchema = z.record(z.string(), z.unknown());
type Snapshot = z.infer<typeof snapshotSchema>;

function snapshot(json: unknown): Snapshot {
  const parsed = snapshotSchema.safeParse(json);
  return parsed.success ? parsed.data : {};
}

function changedFields<Field extends string>(
  fields: readonly Field[],
  before: Snapshot,
  after: Snapshot,
): Field[] {
  return fields.filter((field) => before[field] !== after[field]);
}

type Change = { readonly before: Snapshot; readonly after: Snapshot };

type EntryBase = Pick<WorkOrderActivityEntry, 'id' | 'at' | 'user'>;

function lineDescription(line: Snapshot): string | null {
  const parsed = shortTextSchema.safeParse(line['description']);
  return parsed.success ? parsed.data : null;
}

function updatedEntry(
  base: EntryBase,
  { before, after }: Change,
): WorkOrderActivityEntry {
  return {
    ...base,
    type: 'UPDATED',
    fields: changedFields(WORK_ORDER_ACTIVITY_FIELDS, before, after),
  };
}

function statusEntry(base: EntryBase, change: Change): WorkOrderActivityEntry {
  const from = workOrderStatusSchema.safeParse(change.before['status']);
  const to = workOrderStatusSchema.safeParse(change.after['status']);
  return from.success && to.success
    ? { ...base, type: 'STATUS_CHANGED', from: from.data, to: to.data }
    : updatedEntry(base, change);
}

const ENTRY_BY_ACTION: ReadonlyMap<
  string,
  (base: EntryBase, change: Change) => WorkOrderActivityEntry
> = new Map([
  ['work_order.created', (base) => ({ ...base, type: 'CREATED' })],
  ['work_order.updated', updatedEntry],
  ['work_order.status_changed', statusEntry],
  ['work_order.completed', statusEntry],
  ['work_order.reverted', statusEntry],
  [
    'work_order.lines_reordered',
    (base) => ({ ...base, type: 'LINES_REORDERED' }),
  ],
  [
    'work_order_line.created',
    (base, { after }) => ({
      ...base,
      type: 'LINE_ADDED',
      description: lineDescription(after),
    }),
  ],
  [
    'work_order_line.updated',
    (base, { before, after }) => ({
      ...base,
      type: 'LINE_UPDATED',
      description: lineDescription(after),
      fields: changedFields(WORK_ORDER_LINE_ACTIVITY_FIELDS, before, after),
    }),
  ],
  [
    'work_order_line.deleted',
    (base, { before }) => ({
      ...base,
      type: 'LINE_REMOVED',
      description: lineDescription(before),
    }),
  ],
]);

function toEntries(record: ActivityRecord): WorkOrderActivityEntry[] {
  const toEntry = ENTRY_BY_ACTION.get(record.action);
  if (toEntry === undefined) {
    return [];
  }
  return [
    toEntry(
      { id: record.id, at: toIsoDateTime(record.at), user: record.user },
      {
        before: snapshot(record.beforeJson),
        after: snapshot(record.afterJson),
      },
    ),
  ];
}

export async function listWorkOrderActivity(
  db: Database,
  workOrderId: string,
  options: { readonly limit: number; readonly cursor?: string | undefined },
): Promise<WorkOrderActivityResponse> {
  const subject = await findActivitySubject(db, workOrderId);
  if (subject === null) {
    throw new NotFoundError('Arbetsordern kunde inte hittas.');
  }
  const { page, nextCursor } = await listActivityRecords(
    db,
    subject,
    [...ENTRY_BY_ACTION.keys()],
    options,
  );
  return { data: page.flatMap(toEntries), nextCursor };
}
