import { z } from 'zod';
import {
  checklistAnswerSchema,
  documentNumberSchema,
  documentTotalsSchema,
  isoDateSchema,
  isoDateTimeSchema,
  lineTotalsSchema,
  odometerKmSchema,
  quantityStringSchema,
  unitSchema,
  vatRateBpsSchema,
  workOrderLineTypeSchema,
  workshopDetailsSchema,
} from 'shared';

/**
 * What a quote PDF was rendered from (PROJECT_SPEC.md §4.2, §8.3; B7.4.4).
 *
 * §4.2: "`payloadJson` stores the exact data the PDF was rendered from, so that
 * three years later the document's content can be reconstructed and explained
 * even if the template has changed since."
 *
 * ## Why this lives in the backend and not in `shared`
 *
 * CLAUDE.md puts every API contract in `shared/`, and `shared/schemas/document.ts`
 * follows that rule by typing `payloadJson` as `z.unknown()` — deliberately,
 * because pinning a shape there would make a three-year-old document fail to
 * parse the day its template changed. This schema is the *renderer's* private
 * contract with itself: the template that produced version 1 and the code that
 * reads version 1 back are both here, and neither is the client's business.
 *
 * ## The version field is the whole mechanism
 *
 * `payloadVersion` is not decoration. When B8's template gains a field, this
 * schema gains a version, and the reader dispatches on it — an old document is
 * re-read by the code that understands it rather than being coerced into the
 * new shape and quietly losing a line. Widening this schema in place, without
 * a version, is the failure §4.2 keeps the column to avoid.
 */

/**
 * **Version 2** (2026-12-21): quote lines carry `discountOre`.
 *
 * This is the versioning mechanism described above doing its job rather than
 * a formality. §3.3's per-line discount reaches a quote because the quote's
 * frozen totals are summed from the work order's *discounted* lines — so a
 * version-1 payload, which has no such field, cannot simply be read as a
 * version-2 one. `parseQuotePayload` dispatches on the version and upgrades a
 * version-1 document by setting the discount to `0`, which is not a guess: no
 * line could carry a discount before the column existed.
 */
export const QUOTE_PAYLOAD_VERSION = 2;

/**
 * Reads only the version, so a reader can choose a schema before parsing with
 * it. Every payload this module stores carries one.
 */
const payloadVersionProbe = z.object({
  payloadVersion: z.number().int().min(1),
});

/**
 * The customer as they were **at the moment of sending**, copied rather than
 * referenced — the same snapshot rule §4.2 applies to a work-order line.
 *
 * It is also what makes §5.5 work: a customer anonymised on a GDPR request
 * keeps their documents, and those documents keep the name that was on them.
 * Reading the live customer row at render time would rewrite a three-year-old
 * offert to say "Anonymiserad kund".
 */
const payloadCustomerSchema = z.object({
  name: z.string(),
  orgNumber: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string(),
  email: z.string().nullable(),
});

const payloadVehicleSchema = z.object({
  registrationNumberDisplay: z.string(),
  make: z.string(),
  model: z.string(),
  modelYear: z.number().int().nullable(),
  vin: z.string().nullable(),
});

const payloadLineFields = {
  sortOrder: z.number().int().min(0),
  type: workOrderLineTypeSchema,
  description: z.string(),
  quantity: quantityStringSchema,
  unit: unitSchema,
  unitPriceOre: z.number().int(),
  vatRateBps: vatRateBpsSchema,
  totals: lineTotalsSchema,
} as const;

/** A quote line as version 1 wrote it, before §3.3 had a discount. */
const payloadLineV1Schema = z.object(payloadLineFields);

const payloadLineSchema = z.object({
  ...payloadLineFields,
  /** Per-line discount in whole öre, `≥ 0` (§3.3). `0` when none was given. */
  discountOre: z.number().int().min(0),
});
export type QuotePayloadLine = z.infer<typeof payloadLineSchema>;

/**
 * VAT per rate, each row summed from **already-rounded line values** (§3.3).
 *
 * A single VAT figure is not enough on a Swedish document once two rates
 * appear on one job, and recomputing a rate's VAT from that rate's net total is
 * the öre-level bug §3.3 names. These rows are grouped sums of the line values
 * above, which is why they are stored rather than derived at render time.
 */
const payloadVatSummaryRowSchema = z.object({
  vatRateBps: vatRateBpsSchema,
  netOre: z.number().int(),
  vatOre: z.number().int(),
});
export type QuotePayloadVatRow = z.infer<typeof payloadVatSummaryRowSchema>;

/** Everything both versions of a quote payload share. */
const quotePayloadFields = {
  documentType: z.literal('QUOTE'),
  /**
   * Also the PDF's pinned creation and modification date (B7.4.4). B0.10.1
   * established that this pin is what makes a re-render byte-identical.
   */
  generatedAt: isoDateTimeSchema,
  number: documentNumberSchema,
  validUntil: isoDateSchema,
  workshop: workshopDetailsSchema,
  customer: payloadCustomerSchema,
  vehicle: payloadVehicleSchema,
  workOrder: z.object({
    number: documentNumberSchema.nullable(),
    description: z.string(),
  }),
  vatSummary: z.array(payloadVatSummaryRowSchema),
  totals: documentTotalsSchema,
} as const;

const quotePayloadV1Schema = z.object({
  ...quotePayloadFields,
  payloadVersion: z.literal(1),
  lines: z.array(payloadLineV1Schema),
});

export const quotePayloadSchema = z.object({
  ...quotePayloadFields,
  payloadVersion: z.literal(QUOTE_PAYLOAD_VERSION),
  lines: z.array(payloadLineSchema),
});
export type QuotePayload = z.infer<typeof quotePayloadSchema>;

/**
 * Reads a stored payload back, for a regeneration or an integrity check.
 *
 * A schema rather than a cast: the row was written by an earlier deployment
 * and its shape is a claim until something checks it (CLAUDE.md — data
 * crossing a boundary enters as `unknown`). A `Json` column is exactly such a
 * boundary, even though both ends are ours.
 */
export function parseQuotePayload(value: unknown): QuotePayload {
  // Dispatched on the version rather than tried in turn: a *malformed*
  // version-2 payload must fail with version 2's issues, not with the
  // confusing ones a version-1 schema would produce for it.
  const { payloadVersion } = payloadVersionProbe.parse(value);

  if (payloadVersion === 1) {
    const v1 = quotePayloadV1Schema.parse(value);
    return {
      ...v1,
      payloadVersion: QUOTE_PAYLOAD_VERSION,
      // Not a default and not a guess: before the column existed, no line
      // could carry a discount, so zero is what that document said.
      lines: v1.lines.map((line) => ({ ...line, discountOre: 0 })),
    };
  }

  return quotePayloadSchema.parse(value);
}

// --- Service protocol (B8.3, B8.4.4) -----------------------------------------

export const SERVICE_PROTOCOL_PAYLOAD_VERSION = 1;

/**
 * A performed line, as printed on the protocol (§6.7: "every line performed,
 * parts fitted with article numbers"). Deliberately carries no price: the
 * protocol is a completion record handed over with the keys, not an invoice —
 * §6.6 already covers what the job cost.
 */
const payloadServiceProtocolLineSchema = z.object({
  sortOrder: z.number().int().min(0),
  type: workOrderLineTypeSchema,
  description: z.string(),
  quantity: quantityStringSchema,
  unit: unitSchema,
  /** The article's SKU, or `null` for labour and free-text lines. */
  articleSku: z.string().nullable(),
});
export type ServiceProtocolPayloadLine = z.infer<
  typeof payloadServiceProtocolLineSchema
>;

export const serviceProtocolPayloadSchema = z.object({
  payloadVersion: z.literal(SERVICE_PROTOCOL_PAYLOAD_VERSION),
  documentType: z.literal('SERVICE_PROTOCOL'),
  /** Also the PDF's pinned creation and modification date (B0.10.1). */
  generatedAt: isoDateTimeSchema,
  number: documentNumberSchema,
  workshop: workshopDetailsSchema,
  customer: payloadCustomerSchema,
  vehicle: payloadVehicleSchema,
  workOrder: z.object({
    number: documentNumberSchema.nullable(),
    description: z.string(),
  }),
  performedAt: isoDateTimeSchema,
  odometerKm: odometerKmSchema,
  mechanicName: z.string(),
  lines: z.array(payloadServiceProtocolLineSchema),
  checklist: z.array(checklistAnswerSchema),
  notes: z.string().nullable(),
  nextServiceDueKm: odometerKmSchema.nullable(),
  nextServiceDueDate: isoDateSchema.nullable(),
});
export type ServiceProtocolPayload = z.infer<
  typeof serviceProtocolPayloadSchema
>;

/** Reads a stored payload back, exactly as `parseQuotePayload` does. */
export function parseServiceProtocolPayload(
  value: unknown,
): ServiceProtocolPayload {
  return serviceProtocolPayloadSchema.parse(value);
}

// --- Work receipt / arbetskvitto (B15.5) -------------------------------------

export const WORK_RECEIPT_PAYLOAD_VERSION = 1;

/**
 * A performed, **priced** line on an arbetskvitto (PROJECT_SPEC.md §6.7a).
 *
 * Unlike the service protocol's line (money-free) and like the quote's, it
 * carries prices — and in addition the article/service number and the per-line
 * discount §3.3 adds. `totals.netOre` is already the amount *after* discount,
 * summed into the document totals the §3.3 way.
 */
const payloadWorkReceiptLineSchema = z.object({
  sortOrder: z.number().int().min(0),
  type: workOrderLineTypeSchema,
  description: z.string(),
  /** The article's SKU, or `null` for labour and free-text lines. */
  articleSku: z.string().nullable(),
  quantity: quantityStringSchema,
  unit: unitSchema,
  unitPriceOre: z.number().int(),
  /** Per-line discount in whole öre, `≥ 0` (§3.3). `0` when none was given. */
  discountOre: z.number().int().min(0),
  vatRateBps: vatRateBpsSchema,
  totals: lineTotalsSchema,
});
export type WorkReceiptPayloadLine = z.infer<
  typeof payloadWorkReceiptLineSchema
>;

/** VAT per rate, each row summed from already-rounded line values (§3.3). */
const payloadWorkReceiptVatRowSchema = z.object({
  vatRateBps: vatRateBpsSchema,
  netOre: z.number().int(),
  vatOre: z.number().int(),
});
export type WorkReceiptPayloadVatRow = z.infer<
  typeof payloadWorkReceiptVatRowSchema
>;

export const workReceiptPayloadSchema = z.object({
  payloadVersion: z.literal(WORK_RECEIPT_PAYLOAD_VERSION),
  documentType: z.literal('WORK_RECEIPT'),
  /** Also the PDF's pinned creation and modification date (B0.10.1). */
  generatedAt: isoDateTimeSchema,
  number: documentNumberSchema,
  workshop: workshopDetailsSchema,
  customer: payloadCustomerSchema,
  vehicle: payloadVehicleSchema,
  workOrder: z.object({
    number: documentNumberSchema.nullable(),
    description: z.string(),
  }),
  /**
   * The day the work was performed, **chosen by the person issuing the
   * receipt** — a job finished on Friday is often written up on Monday, and
   * the document has to say Friday (owner's decision, 2026-12-21).
   *
   * A calendar date, not an instant: a receipt states a day, and `timestamptz`
   * sliced to ten characters states a day *in UTC*, which is yesterday's for
   * every job finished after 23:00 Swedish winter time. §3.6 already says a
   * date with no time component is a `date`. `On`, not `At`, so the two can
   * never be confused with the protocol's `performedAt`, which is an instant.
   */
  performedOn: isoDateSchema,
  /**
   * Required (§6.7a, amended 2026-12-21). The reading is what makes the
   * receipt usable as a service record afterwards — the next workshop reads
   * the km off this document — so it is refused at creation rather than
   * printed as a blank.
   */
  odometerKm: odometerKmSchema,
  mechanicName: z.string(),
  lines: z.array(payloadWorkReceiptLineSchema),
  vatSummary: z.array(payloadWorkReceiptVatRowSchema),
  totals: documentTotalsSchema,
  /** Free-text *övrig info* — recommendations and remarks (§6.7a). */
  otherInfo: z.string().nullable(),
  nextServiceDueKm: odometerKmSchema.nullable(),
  nextServiceDueDate: isoDateSchema.nullable(),
});
export type WorkReceiptPayload = z.infer<typeof workReceiptPayloadSchema>;

/** Reads a stored payload back, exactly as `parseQuotePayload` does. */
export function parseWorkReceiptPayload(value: unknown): WorkReceiptPayload {
  return workReceiptPayloadSchema.parse(value);
}
