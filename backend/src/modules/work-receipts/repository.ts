import {
  calculateWorkOrderTotals,
  ore,
  parseDecimal,
  sumDiscountOre,
  type DocumentTotalsDto,
  type LineTotals,
  type WorkReceipt,
  type WorkReceiptDetail,
  type WorkReceiptLine,
  type WorkReceiptListItem,
  type WorkReceiptStatus,
} from 'shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Database } from '../../lib/prisma.js';
import { toDecimalString } from '../../lib/dto-decimal.js';
import {
  toIsoDateOrNull,
  toIsoDateTime,
  toIsoDateTimeOrNull,
} from '../../lib/dto-dates.js';

/**
 * Data access for arbetskvitton (PROJECT_SPEC.md §4.2, §6.7a, §8.2).
 *
 * `quotes/repository.ts`'s shape, field for field, including the one thing
 * that is easy to read past: **the document totals come from the stored
 * columns and only the per-line values are computed**. A work order computes
 * both because its lines change; a receipt stores them because its lines do
 * not, and because the numbers a customer was given must survive a later
 * change to how totals are calculated.
 *
 * Every function returns a plain DTO, never a Prisma model, and every
 * `Decimal` becomes a string on the way out (§8.2).
 */

const workReceiptFields = {
  id: true,
  workOrderId: true,
  number: true,
  revision: true,
  supersedesWorkReceiptId: true,
  status: true,
  performedOn: true,
  odometerKm: true,
  performedByUserId: true,
  netOre: true,
  vatOre: true,
  grossOre: true,
  roundingOre: true,
  otherInfo: true,
  nextServiceDueKm: true,
  nextServiceDueDate: true,
  documentId: true,
  finalisedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const workReceiptLineFields = {
  id: true,
  workReceiptId: true,
  sortOrder: true,
  type: true,
  articleId: true,
  articleSku: true,
  description: true,
  quantity: true,
  unit: true,
  unitPriceOre: true,
  discountOre: true,
  vatRateBps: true,
} as const;

/**
 * Lines in display order, which is also the order the totals were summed in.
 * `id` breaks a tie so two lines sharing a `sortOrder` do not swap places
 * between two reads — mirroring `QUOTE_LINE_ORDER_BY`.
 */
export const WORK_RECEIPT_LINE_ORDER_BY: Prisma.WorkReceiptLineOrderByWithRelationInput[] =
  [{ sortOrder: 'asc' }, { id: 'asc' }];

const relationFields = {
  workOrder: {
    select: {
      id: true,
      number: true,
      description: true,
      customer: { select: { id: true, type: true, name: true, phone: true } },
      vehicle: {
        select: {
          id: true,
          registrationNumber: true,
          registrationNumberDisplay: true,
          make: true,
          model: true,
        },
      },
    },
  },
  performedBy: { select: { id: true, name: true, role: true } },
} as const;

const workReceiptDetailFields = {
  ...workReceiptFields,
  ...relationFields,
  lines: { select: workReceiptLineFields, orderBy: WORK_RECEIPT_LINE_ORDER_BY },
} as const;

export type WorkReceiptRecord = Prisma.WorkReceiptGetPayload<{
  select: typeof workReceiptFields;
}>;

export type WorkReceiptLineRecord = Prisma.WorkReceiptLineGetPayload<{
  select: typeof workReceiptLineFields;
}>;

export type WorkReceiptDetailRecord = Prisma.WorkReceiptGetPayload<{
  select: typeof workReceiptDetailFields;
}>;

export const WORK_RECEIPT_SELECT = workReceiptFields;
export const WORK_RECEIPT_LINE_SELECT = workReceiptLineFields;
export const WORK_RECEIPT_DETAIL_SELECT = workReceiptDetailFields;

// --- Totals ------------------------------------------------------------------

/**
 * A stored line as the money helpers want it. The VAT rate and the discount
 * are the line's own snapshots, never the article's or the work order's
 * current ones — that is the point of the snapshot (§4.2).
 */
export function toWorkReceiptLineInput(record: WorkReceiptLineRecord): {
  unitPriceOre: ReturnType<typeof ore>;
  quantity: ReturnType<typeof parseDecimal>;
  vatRateBps: number;
  discountOre: ReturnType<typeof ore>;
} {
  return {
    unitPriceOre: ore(record.unitPriceOre),
    quantity: parseDecimal(toDecimalString(record.quantity)),
    vatRateBps: record.vatRateBps,
    discountOre: ore(record.discountOre),
  };
}

export function computeWorkReceiptLineTotals(
  lines: readonly WorkReceiptLineRecord[],
): readonly LineTotals[] {
  return calculateWorkOrderTotals(lines.map(toWorkReceiptLineInput)).lines;
}

/**
 * The stored totals, as the API reports them. `roundedGrossOre` is derived
 * rather than stored: it is `grossOre + roundingOre`, and a stored addition is
 * a fifth column that can disagree with the four that are the record.
 */
export function toStoredTotalsDto(record: {
  netOre: number;
  vatOre: number;
  grossOre: number;
  roundingOre: number;
}): DocumentTotalsDto {
  return {
    netOre: record.netOre,
    vatOre: record.vatOre,
    grossOre: record.grossOre,
    roundingOre: record.roundingOre,
    roundedGrossOre: record.grossOre + record.roundingOre,
  };
}

// --- DTO mapping -------------------------------------------------------------

export function toWorkReceiptDto(record: WorkReceiptRecord): WorkReceipt {
  return {
    id: record.id,
    workOrderId: record.workOrderId,
    number: record.number,
    revision: record.revision,
    supersedesWorkReceiptId: record.supersedesWorkReceiptId,
    status: record.status,
    // A `date` column: `YYYY-MM-DD`, no time part and no zone (§3.6).
    // Non-null in the database, so the null branch is unreachable — but
    // `toIsoDateOrNull` is the one mapper that exists, and `?? ''` is a lie
    // the schema then rejects loudly rather than a value that reaches a PDF.
    performedOn: toIsoDateOrNull(record.performedOn) ?? '',
    odometerKm: record.odometerKm,
    performedByUserId: record.performedByUserId,
    netOre: record.netOre,
    vatOre: record.vatOre,
    grossOre: record.grossOre,
    roundingOre: record.roundingOre,
    otherInfo: record.otherInfo,
    nextServiceDueKm: record.nextServiceDueKm,
    nextServiceDueDate: toIsoDateOrNull(record.nextServiceDueDate),
    documentId: record.documentId,
    finalisedAt: toIsoDateTimeOrNull(record.finalisedAt),
    createdAt: toIsoDateTime(record.createdAt),
    updatedAt: toIsoDateTime(record.updatedAt),
  };
}

function toWorkReceiptLineDto(
  record: WorkReceiptLineRecord,
  totals: LineTotals,
): WorkReceiptLine {
  return {
    id: record.id,
    workReceiptId: record.workReceiptId,
    sortOrder: record.sortOrder,
    type: record.type,
    articleId: record.articleId,
    articleSku: record.articleSku,
    description: record.description,
    quantity: toDecimalString(record.quantity),
    unit: record.unit,
    unitPriceOre: record.unitPriceOre,
    discountOre: record.discountOre,
    vatRateBps: record.vatRateBps,
    totals: {
      netOre: totals.netOre,
      vatOre: totals.vatOre,
      grossOre: totals.grossOre,
    },
  };
}

/**
 * Only reachable if the computed totals and the lines ever stop being
 * index-aligned, which they cannot be — but `noUncheckedIndexedAccess` is on
 * and the alternative is the `!` CLAUDE.md bans.
 */
const EMPTY_LINE_TOTALS: LineTotals = {
  netOre: ore(0),
  vatOre: ore(0),
  grossOre: ore(0),
};

function toRelationsDto(record: WorkReceiptDetailRecord): {
  customer: WorkReceiptDetail['customer'];
  vehicle: WorkReceiptDetail['vehicle'];
  performedBy: WorkReceiptDetail['performedBy'];
} {
  return {
    customer: {
      id: record.workOrder.customer.id,
      type: record.workOrder.customer.type,
      name: record.workOrder.customer.name,
      phone: record.workOrder.customer.phone,
    },
    vehicle: {
      id: record.workOrder.vehicle.id,
      registrationNumber: record.workOrder.vehicle.registrationNumber,
      registrationNumberDisplay:
        record.workOrder.vehicle.registrationNumberDisplay,
      make: record.workOrder.vehicle.make,
      model: record.workOrder.vehicle.model,
    },
    performedBy: {
      id: record.performedBy.id,
      name: record.performedBy.name,
      role: record.performedBy.role,
    },
  };
}

export function toWorkReceiptDetailDto(
  record: WorkReceiptDetailRecord,
): WorkReceiptDetail {
  const lineTotals = computeWorkReceiptLineTotals(record.lines);

  return {
    ...toWorkReceiptDto(record),
    ...toRelationsDto(record),
    workOrderNumber: record.workOrder.number,
    lines: record.lines.map((line, index) =>
      toWorkReceiptLineDto(line, lineTotals[index] ?? EMPTY_LINE_TOTALS),
    ),
    totals: toStoredTotalsDto(record),
    // Summed from the snapshot lines, not stored — see the quote repository's
    // note: the frozen totals are the four columns §3.3 names.
    discountOre: sumDiscountOre(record.lines),
  };
}

function toWorkReceiptListItemDto(
  record: WorkReceiptDetailRecord,
): WorkReceiptListItem {
  return {
    ...toWorkReceiptDto(record),
    ...toRelationsDto(record),
    lineCount: record.lines.length,
    totals: toStoredTotalsDto(record),
  };
}

// --- Reads -------------------------------------------------------------------

export function findWorkReceiptRecord(
  db: Database | Prisma.TransactionClient,
  id: string,
): Promise<WorkReceiptRecord | null> {
  return db.workReceipt.findUnique({
    where: { id },
    select: workReceiptFields,
  });
}

export function findWorkReceiptDetailRecord(
  db: Database | Prisma.TransactionClient,
  id: string,
): Promise<WorkReceiptDetailRecord | null> {
  return db.workReceipt.findUnique({
    where: { id },
    select: workReceiptDetailFields,
  });
}

export function findWorkReceiptLineRecords(
  db: Database | Prisma.TransactionClient,
  workReceiptId: string,
): Promise<WorkReceiptLineRecord[]> {
  return db.workReceiptLine.findMany({
    where: { workReceiptId },
    select: workReceiptLineFields,
    orderBy: WORK_RECEIPT_LINE_ORDER_BY,
  });
}

export type ListWorkReceiptsOptions = {
  readonly limit: number;
  readonly cursor?: string | undefined;
  readonly status?: WorkReceiptStatus | undefined;
  readonly workOrderId?: string | undefined;
};

/**
 * Cursor pagination on `id DESC` — a UUIDv7, unique and monotonic by creation
 * time, so §8.1's composite cursor is not needed. `number` is deliberately not
 * the sort key: a draft has none, and sorting by a nullable column puts every
 * unfinalised receipt at one end of the list.
 */
export async function listWorkReceipts(
  db: Database,
  options: ListWorkReceiptsOptions,
): Promise<{ data: WorkReceiptListItem[]; nextCursor: string | null }> {
  const rows = await db.workReceipt.findMany({
    where: {
      ...(options.status === undefined ? {} : { status: options.status }),
      ...(options.workOrderId === undefined
        ? {}
        : { workOrderId: options.workOrderId }),
    },
    select: workReceiptDetailFields,
    orderBy: { id: 'desc' },
    take: options.limit + 1,
    ...(options.cursor === undefined
      ? {}
      : { cursor: { id: options.cursor }, skip: 1 }),
  });

  const page = rows.slice(0, options.limit);
  const nextCursor =
    rows.length > options.limit ? (page.at(-1)?.id ?? null) : null;

  return { data: page.map(toWorkReceiptListItemDto), nextCursor };
}
