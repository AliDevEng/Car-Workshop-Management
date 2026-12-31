import { z } from 'zod';
import { paginatedResponseSchema } from './common.js';
import { idSchema, isoDateTimeSchema, shortTextSchema } from './primitives.js';
import { userSummarySchema } from './user.js';
import { workOrderStatusSchema } from './work-order.js';

/**
 * What has happened to one work order — PROJECT_SPEC.md §6.5.
 *
 * Read from the audit log, but deliberately not the audit log: that is for
 * administrators and carries full before and after values and an address hash.
 * This says who did what and when, and *which* fields changed — never to or
 * from which value — so it can be shown to everybody who can open the order.
 */

export const WORK_ORDER_ACTIVITY_FIELDS = [
  'description',
  'customerId',
  'vehicleId',
  'assignedUserId',
  'odometerKmIn',
  'odometerKmOut',
  'internalNote',
] as const;
export type WorkOrderActivityField =
  (typeof WORK_ORDER_ACTIVITY_FIELDS)[number];

export const WORK_ORDER_LINE_ACTIVITY_FIELDS = [
  'type',
  'articleId',
  'description',
  'quantity',
  'unit',
  'unitPriceOre',
  'discountOre',
  'vatRateBps',
] as const;
export type WorkOrderLineActivityField =
  (typeof WORK_ORDER_LINE_ACTIVITY_FIELDS)[number];

const activityFields = {
  id: idSchema,
  at: isoDateTimeSchema,
  /** Null for something a scheduled job did, or a removed account. */
  user: userSummarySchema.nullable(),
};

/** The line's text as it read then. Null if the log does not hold it. */
const lineDescriptionSchema = shortTextSchema.nullable();

export const workOrderActivityEntrySchema = z.discriminatedUnion('type', [
  z.object({ ...activityFields, type: z.literal('CREATED') }),
  z.object({
    ...activityFields,
    type: z.literal('UPDATED'),
    fields: z.array(z.enum(WORK_ORDER_ACTIVITY_FIELDS)),
  }),
  z.object({
    ...activityFields,
    type: z.literal('STATUS_CHANGED'),
    from: workOrderStatusSchema,
    to: workOrderStatusSchema,
  }),
  z.object({ ...activityFields, type: z.literal('LINES_REORDERED') }),
  z.object({
    ...activityFields,
    type: z.literal('LINE_ADDED'),
    description: lineDescriptionSchema,
  }),
  z.object({
    ...activityFields,
    type: z.literal('LINE_UPDATED'),
    description: lineDescriptionSchema,
    fields: z.array(z.enum(WORK_ORDER_LINE_ACTIVITY_FIELDS)),
  }),
  z.object({
    ...activityFields,
    type: z.literal('LINE_REMOVED'),
    description: lineDescriptionSchema,
  }),
]);
export type WorkOrderActivityEntry = z.infer<
  typeof workOrderActivityEntrySchema
>;

/** `GET /api/work-orders/:id/activity` — newest first, cursor-paginated. */
export const workOrderActivityResponseSchema = paginatedResponseSchema(
  workOrderActivityEntrySchema,
);
export type WorkOrderActivityResponse = z.infer<
  typeof workOrderActivityResponseSchema
>;
