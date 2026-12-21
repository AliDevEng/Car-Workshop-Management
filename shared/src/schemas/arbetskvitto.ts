import { z } from 'zod';
import { cursorQuerySchema, paginatedResponseSchema } from './common.js';
import { customerSummarySchema } from './customer.js';
import {
  discountOreSchema,
  documentNumberSchema,
  computedOreSchema,
  documentTotalsSchema,
  idSchema,
  isoDateSchema,
  isoDateTimeSchema,
  lineTotalsSchema,
  noteSchema,
  odometerKmSchema,
  optionalIdSchema,
  oreSchema,
  quantityStringSchema,
  shortTextSchema,
  sortOrderSchema,
  timestampFields,
  vatRateBpsSchema,
} from './primitives.js';
import { unitSchema } from './article.js';
import { userSummarySchema } from './user.js';
import { vehicleSummarySchema } from './vehicle.js';
import { workOrderLineTypeSchema } from './work-order.js';

/**
 * The arbetskvitto — PROJECT_SPEC.md §4.2 (`WorkReceipt`), §4.4 (`AK-`),
 * §6.7a.
 *
 * The combined, priced document a customer is handed after a completed job,
 * and the practical stand-in for a service protocol on the many jobs that need
 * no formal checklist. It mirrors `quote.ts` deliberately, because §6.7a makes
 * the same decisions §6.6 does: the lines are a **snapshot** taken when the
 * receipt is created, a `DRAFT` is editable, finalising spends the §4.4 number
 * and freezes the record, and a correction is a new revision rather than an
 * edit of the document the customer is holding.
 *
 * Where it differs from a quote, it differs on purpose:
 *
 * - it is made from a **completed** work order, not from any order;
 * - it carries the per-line discount §3.3 adds, the article number §6.7a
 *   prints, and a *required* odometer reading;
 * - it names the day the work was **performed**, chosen freely, rather than a
 *   validity date;
 * - it has no customer answer to record. It is a receipt, not an offer — and
 *   it records no payment either (§1.4): the formal receipt or invoice still
 *   comes from the workshop's accounting process.
 */

export const WORK_RECEIPT_STATUSES = ['DRAFT', 'FINALISED'] as const;
export type WorkReceiptStatus = (typeof WORK_RECEIPT_STATUSES)[number];

export const WORK_RECEIPT_STATUS_LABELS: Readonly<
  Record<WorkReceiptStatus, string>
> = {
  DRAFT: 'Utkast',
  FINALISED: 'Slutfört',
};

export const workReceiptStatusSchema = z.enum(WORK_RECEIPT_STATUSES);

/**
 * A line **as it stood when the receipt was created**, copied out of the work
 * order rather than referenced (§4.2's snapshot rule).
 *
 * `articleSku` is part of the snapshot and not a join: §6.7a prints an article
 * number, and an SKU corrected next year must not change what a customer's
 * copy says the part was. `articleId` stays for traceability, exactly as it
 * does on a quote line.
 */
export const workReceiptLineSchema = z.object({
  id: idSchema,
  workReceiptId: idSchema,
  sortOrder: sortOrderSchema,
  type: workOrderLineTypeSchema,
  /** Traceability only. Never joined for display (§4.2). */
  articleId: optionalIdSchema,
  /** The article number as printed, or `null` for labour and free text. */
  articleSku: shortTextSchema.nullable(),
  description: shortTextSchema,
  quantity: quantityStringSchema,
  unit: unitSchema,
  unitPriceOre: oreSchema,
  /** Subtracted from this line's subtotal before VAT (§3.3). */
  discountOre: discountOreSchema,
  vatRateBps: vatRateBpsSchema,
  /** Computed from the fields above, in the §3.3 order. */
  totals: lineTotalsSchema,
});
export type WorkReceiptLine = z.infer<typeof workReceiptLineSchema>;

/**
 * The totals are **stored** rather than recomputed on read — `quote.ts`'s
 * reasoning exactly. A work order's lines go on changing, so a stored total
 * there would drift; a receipt's lines are frozen at creation, and the numbers
 * the customer was given must survive a later change to how totals are
 * calculated.
 */
export const workReceiptSchema = z.object({
  id: idSchema,
  workOrderId: idSchema,
  /**
   * `AK-2026-0001`, and **null while the receipt is a `DRAFT`** (§4.4): the
   * number is spent on finalisation, so an abandoned draft leaves no gap.
   */
  number: documentNumberSchema.nullable(),
  /** Which version of this work order's receipt this is, counting from 1. */
  revision: z.number().int().min(1),
  /** The finalised receipt this one corrects, if it is a correction. */
  supersedesWorkReceiptId: optionalIdSchema,
  status: workReceiptStatusSchema,
  /**
   * The day the work was performed, chosen by whoever issues the receipt — a
   * job finished on Friday is often written up on Monday, and the document has
   * to say Friday (§6.7a, decision log 2026-12-21). A calendar date, not an
   * instant: a receipt states a day (§3.6).
   */
  performedOn: isoDateSchema,
  /** Required (§6.7a). Stored in km, and printed in km on this document. */
  odometerKm: odometerKmSchema,
  performedByUserId: idSchema,
  netOre: oreSchema,
  vatOre: oreSchema,
  grossOre: oreSchema,
  /** Display-only öresavrundning. Never fed back into line values (§3.3). */
  roundingOre: oreSchema,
  /** §6.7a's free-text *övrig info* — recommendations and remarks. */
  otherInfo: noteSchema.nullable(),
  nextServiceDueKm: odometerKmSchema.nullable(),
  nextServiceDueDate: isoDateSchema.nullable(),
  documentId: optionalIdSchema,
  /** Once set, the receipt is immutable (§6.7a). */
  finalisedAt: isoDateTimeSchema.nullable(),
  ...timestampFields,
});
export type WorkReceipt = z.infer<typeof workReceiptSchema>;

export const workReceiptDetailSchema = workReceiptSchema.extend({
  customer: customerSummarySchema,
  vehicle: vehicleSummarySchema,
  workOrderNumber: documentNumberSchema.nullable(),
  performedBy: userSummarySchema,
  lines: z.array(workReceiptLineSchema),
  totals: documentTotalsSchema,
  /** The snapshot lines' discounts, summed, excluding VAT. See §3.3. */
  discountOre: computedOreSchema,
});
export type WorkReceiptDetail = z.infer<typeof workReceiptDetailSchema>;

export const workReceiptListItemSchema = workReceiptSchema.extend({
  customer: customerSummarySchema,
  vehicle: vehicleSummarySchema,
  performedBy: userSummarySchema,
  lineCount: z.number().int().min(0),
  totals: documentTotalsSchema,
});
export type WorkReceiptListItem = z.infer<typeof workReceiptListItemSchema>;

export const workReceiptListResponseSchema = paginatedResponseSchema(
  workReceiptListItemSchema,
);
export type WorkReceiptListResponse = z.infer<
  typeof workReceiptListResponseSchema
>;

/**
 * The fields a receipt carries of its own, as the caller supplies them.
 *
 * Declared once, bare, and used to build **both** inputs below. Deriving the
 * update schema from the create schema with `.partial()` is the Zod 4 trap
 * CLAUDE.md names — a `.default()` is re-applied on every `PATCH` — and the
 * way not to meet it is to have no defaults to re-apply: `performedOn`
 * defaults to today in the service, where the workshop's timezone is known
 * (§3.6), and never in a schema.
 */
const workReceiptFields = {
  performedOn: isoDateSchema,
  odometerKm: odometerKmSchema,
  otherInfo: noteSchema,
  nextServiceDueKm: odometerKmSchema,
  nextServiceDueDate: isoDateSchema,
} as const;

/**
 * Creating a `DRAFT` from a completed work order. The order is the path
 * parameter, not a body field — the lines being snapshotted are its — and the
 * same shape is reused by `POST /api/work-receipts/:id/correct`, exactly as
 * `createQuoteInputSchema` is reused by `reviseQuote`.
 *
 * `odometerKm` is the one required field: §6.7a makes the reading mandatory,
 * because the receipt doubles as the service record the next workshop reads
 * the mileage off.
 */
export const createWorkReceiptInputSchema = z.object({
  performedOn: workReceiptFields.performedOn.optional(),
  odometerKm: workReceiptFields.odometerKm,
  otherInfo: workReceiptFields.otherInfo.optional(),
  nextServiceDueKm: workReceiptFields.nextServiceDueKm.optional(),
  nextServiceDueDate: workReceiptFields.nextServiceDueDate.optional(),
});
export type CreateWorkReceiptInput = z.infer<
  typeof createWorkReceiptInputSchema
>;

/**
 * Everything a receipt may still change while it is a `DRAFT`.
 *
 * The lines are deliberately absent: they are a snapshot of the work order,
 * and the way to change them is to change the order and take a fresh receipt.
 * Editing the copy would leave two answers to "what was performed and charged"
 * — the drift the snapshot exists to prevent.
 */
export const updateWorkReceiptInputSchema = z
  .object({
    performedOn: workReceiptFields.performedOn,
    odometerKm: workReceiptFields.odometerKm,
    otherInfo: workReceiptFields.otherInfo.nullable(),
    nextServiceDueKm: workReceiptFields.nextServiceDueKm.nullable(),
    nextServiceDueDate: workReceiptFields.nextServiceDueDate.nullable(),
  })
  .partial();
export type UpdateWorkReceiptInput = z.infer<
  typeof updateWorkReceiptInputSchema
>;

/**
 * Finalising renders the PDF, writes the `Document`, spends the §4.4 number
 * and freezes the receipt. It carries no body: everything it needs is already
 * on the record, and a field here would be a way to change a receipt at the
 * moment it stops being changeable.
 */
export const workReceiptResponseSchema = z.object({
  workReceipt: workReceiptDetailSchema,
});
export type WorkReceiptResponse = z.infer<typeof workReceiptResponseSchema>;

export const workReceiptListQuerySchema = cursorQuerySchema.extend({
  status: workReceiptStatusSchema.optional(),
  workOrderId: idSchema.optional(),
});
export type WorkReceiptListQuery = z.infer<typeof workReceiptListQuerySchema>;

export const workReceiptIdParamsSchema = z.object({ id: idSchema });
export type WorkReceiptIdParams = z.infer<typeof workReceiptIdParamsSchema>;
