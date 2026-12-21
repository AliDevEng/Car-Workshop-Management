import { ore, sumLines, type LineTotals, type WorkshopDetails } from 'shared';
import { toDecimalString } from '../../lib/dto-decimal.js';
import {
  WORK_RECEIPT_PAYLOAD_VERSION,
  workReceiptPayloadSchema,
  type WorkReceiptPayload,
  type WorkReceiptPayloadVatRow,
} from '../../pdf/payload.js';
import type {
  PayloadCustomerRecord,
  PayloadVehicleRecord,
} from '../quotes/payload.js';
import {
  computeWorkReceiptLineTotals,
  toStoredTotalsDto,
  type WorkReceiptLineRecord,
  type WorkReceiptRecord,
} from './repository.js';

/**
 * Assembling what an arbetskvitto PDF is rendered from (§4.2, §8.3; B15.4).
 *
 * The only place a database row turns into a `WorkReceiptPayload`, and kept
 * apart from the template for the two reasons `quotes/payload.ts` gives: the
 * template can be rendered from a fixture with no database at all, and a
 * regeneration three years from now reads the stored payload rather than
 * re-running this function against rows that have since changed.
 *
 * `PayloadCustomerRecord` and `PayloadVehicleRecord` are imported from the
 * quote's builder rather than redeclared. They describe *what a document
 * prints about a customer and a car*, which is one fact about this system, not
 * one per document type — and two copies would drift the first time a document
 * needed a field the other did not.
 */

export type BuildWorkReceiptPayloadInput = {
  readonly workReceipt: WorkReceiptRecord;
  readonly lines: readonly WorkReceiptLineRecord[];
  readonly number: string;
  /** The chosen calendar date of the work, `YYYY-MM-DD` (§6.7a). */
  readonly performedOn: string;
  readonly nextServiceDueDate: string | null;
  readonly generatedAt: Date;
  readonly workshop: WorkshopDetails;
  readonly customer: PayloadCustomerRecord;
  readonly vehicle: PayloadVehicleRecord;
  readonly mechanicName: string;
  readonly workOrder: {
    readonly number: string | null;
    readonly description: string;
  };
};

/**
 * VAT per rate, each row summed from **already-rounded line values** (§3.3).
 *
 * The same function `quotes/payload.ts` has, over this module's own line
 * record. It is not shared with that one, and the reason is worth stating:
 * sharing it would mean a generic over "anything with a `vatRateBps`", which
 * reads as indirection rather than as §3.3 — and the arithmetic that must not
 * be done the other way round is in `sumLines`, which *is* shared and only
 * ever adds already-rounded values.
 *
 * Rows come out ordered by rate so two renders of one payload cannot differ in
 * row order, which would defeat B0.10.1's byte-identical regeneration for a
 * reason nobody would think to look for.
 */
export function buildVatSummary(
  lines: readonly WorkReceiptLineRecord[],
  lineTotals: readonly LineTotals[],
): WorkReceiptPayloadVatRow[] {
  const byRate = new Map<number, LineTotals[]>();

  lines.forEach((line, index) => {
    const totals = lineTotals[index];
    if (totals === undefined) {
      return;
    }
    const bucket = byRate.get(line.vatRateBps);
    if (bucket === undefined) {
      byRate.set(line.vatRateBps, [totals]);
    } else {
      bucket.push(totals);
    }
  });

  return [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([vatRateBps, totals]) => {
      const summed = sumLines(totals);
      return { vatRateBps, netOre: summed.netOre, vatOre: summed.vatOre };
    });
}

/**
 * Builds the payload and **validates it against its own schema** before it is
 * stored or rendered.
 *
 * Parsing what we just constructed looks redundant and is not: the payload is
 * about to become the authoritative explanation of a document that will
 * outlive this deployment, and a field that quietly went `undefined` would be
 * discovered years later by someone trying to reconstruct it, when nothing can
 * be done. Failing here costs one 500 and a stack trace.
 */
export function buildWorkReceiptPayload(
  input: BuildWorkReceiptPayloadInput,
): WorkReceiptPayload {
  const lineTotals = computeWorkReceiptLineTotals(input.lines);

  return workReceiptPayloadSchema.parse({
    payloadVersion: WORK_RECEIPT_PAYLOAD_VERSION,
    documentType: 'WORK_RECEIPT',
    generatedAt: input.generatedAt.toISOString(),
    number: input.number,
    workshop: input.workshop,
    customer: input.customer,
    vehicle: input.vehicle,
    workOrder: input.workOrder,
    performedOn: input.performedOn,
    odometerKm: input.workReceipt.odometerKm,
    mechanicName: input.mechanicName,
    lines: input.lines.map((line, index) => {
      const totals = lineTotals[index];
      return {
        sortOrder: line.sortOrder,
        type: line.type,
        description: line.description,
        articleSku: line.articleSku,
        quantity: toDecimalString(line.quantity),
        unit: line.unit,
        unitPriceOre: line.unitPriceOre,
        discountOre: line.discountOre,
        vatRateBps: line.vatRateBps,
        totals: {
          netOre: totals?.netOre ?? ore(0),
          vatOre: totals?.vatOre ?? ore(0),
          grossOre: totals?.grossOre ?? ore(0),
        },
      };
    }),
    vatSummary: buildVatSummary(input.lines, lineTotals),
    // The **stored** totals, not a fresh computation. The document must say
    // what the record says; recomputing here would let a future change to the
    // rounding rules silently reprint an old receipt with new numbers.
    totals: toStoredTotalsDto(input.workReceipt),
    otherInfo: input.workReceipt.otherInfo,
    nextServiceDueKm: input.workReceipt.nextServiceDueKm,
    nextServiceDueDate: input.nextServiceDueDate,
  });
}
