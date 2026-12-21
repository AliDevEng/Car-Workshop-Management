import {
  ConflictError,
  NotFoundError,
  calculateWorkOrderTotals,
  isStorableTotal,
  ore,
  parseDecimal,
  stockholmDate,
  type CreateWorkReceiptInput,
  type UpdateWorkReceiptInput,
  type WorkReceiptDetail,
  type WorkReceiptListResponse,
  type WorkReceiptResponse,
  type WorkshopDetails,
} from 'shared';
import { getWorkshopDetails } from '../../config/settings.js';
import { writeAuditLog } from '../../lib/audit.js';
import { toDateColumn } from '../../lib/date-column.js';
import {
  DOCUMENT_NUMBER_PREFIXES,
  nextDocumentNumber,
} from '../../lib/document-numbering.js';
import { toDecimalString } from '../../lib/dto-decimal.js';
import { toIsoDateOrNull } from '../../lib/dto-dates.js';
import { fieldError } from '../../lib/field-error.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Database } from '../../lib/prisma.js';
import { renderPdf } from '../../pdf/renderer.js';
import { WorkReceiptDocument } from '../../pdf/templates/arbetskvitto.js';
import {
  documentRelativePath,
  storeDocumentFile,
} from '../documents/storage.js';
import { buildWorkReceiptPayload } from './payload.js';
import {
  findWorkReceiptDetailRecord,
  findWorkReceiptLineRecords,
  findWorkReceiptRecord,
  listWorkReceipts,
  toWorkReceiptDetailDto,
  type ListWorkReceiptsOptions,
  type WorkReceiptRecord,
} from './repository.js';

/**
 * Arbetskvitton (PROJECT_SPEC.md §4.2, §6.7a; B15.4).
 *
 * The same three rules that hold `quotes/service.ts` together, because §6.7a
 * makes the same decisions §6.6 does:
 *
 * 1. **A receipt is a snapshot, not a view.** Its lines are copied out of the
 *    work order when it is created and never read back from it, and its totals
 *    are frozen at the same moment. What the customer was handed does not
 *    change afterwards.
 * 2. **Finalising is the finalisation.** It spends the §4.4 `AK-` number,
 *    renders and stores the PDF, and freezes the record — all in one
 *    transaction, so a receipt can never be `FINALISED` without the document
 *    it names.
 * 3. **A finalised receipt is never edited.** A correction is
 *    `correctWorkReceipt`, which creates the next revision pointing back at
 *    this one.
 *
 * The one rule that is this module's own: a receipt is made from a
 * **completed** work order. A quote is a conversation about work not yet done;
 * a receipt is the record of work that is finished, and issuing one for a job
 * still on the lift would price lines that are still being added to.
 */

const RECEIPT_NOT_FOUND = 'Arbetskvittot kunde inte hittas.';
const WORK_ORDER_NOT_FOUND = 'Arbetsordern kunde inte hittas.';

const NO_LINES =
  'Arbetsordern har inga rader att kvittera. Lägg till minst en rad först.';

const WORK_ORDER_NOT_COMPLETED =
  'Ett arbetskvitto kan bara skapas för en slutförd arbetsorder. ' +
  'Slutför arbetsordern först.';

const NOT_A_DRAFT =
  'Ett slutfört arbetskvitto kan inte ändras. Skapa en rättelse i stället.';

const ALREADY_CORRECTED =
  'Arbetskvittot har redan en rättelse. Utgå från den i stället.';

const CANNOT_CORRECT_DRAFT =
  'Ett utkast ändras direkt — en rättelse skapas först när arbetskvittot har ' +
  'slutförts.';

const PERFORMED_ON_IN_FUTURE =
  'Datumet kan inte ligga i framtiden. Välj dagens datum eller tidigare.';

// --- Shared helpers ----------------------------------------------------------

/** What the audit log records about a receipt. Money, so §4.2 audits it. */
function auditSnapshot(record: WorkReceiptRecord): Record<string, unknown> {
  return {
    number: record.number,
    revision: record.revision,
    status: record.status,
    performedOn: toIsoDateOrNull(record.performedOn),
    odometerKm: record.odometerKm,
    netOre: record.netOre,
    vatOre: record.vatOre,
    grossOre: record.grossOre,
    roundingOre: record.roundingOre,
    documentId: record.documentId,
  };
}

async function loadWorkReceipt(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<WorkReceiptRecord> {
  const record = await findWorkReceiptRecord(tx, id);
  if (record === null) {
    throw new NotFoundError(RECEIPT_NOT_FOUND);
  }
  return record;
}

/**
 * Loads the whole receipt for a response, after a write inside the same
 * transaction. Re-reading rather than assembling the answer from what was
 * written, for the reason `quotes/service.ts` gives: a hand-assembled response
 * is how a screen ends up disagreeing with the database it just wrote to.
 */
async function loadWorkReceiptResponse(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<WorkReceiptResponse> {
  const record = await findWorkReceiptDetailRecord(tx, id);
  if (record === null) {
    throw new NotFoundError(RECEIPT_NOT_FOUND);
  }
  return { workReceipt: toWorkReceiptDetailDto(record) };
}

/** A `date` column as the wire format writes it — `YYYY-MM-DD` (§3.6). */
function toLocalDate(value: Date): string {
  return toIsoDateOrNull(value) ?? '';
}

/**
 * The performance date: the caller's, or the workshop's today.
 *
 * Back-dating is the point (§6.7a) and is not bounded — a job written up a
 * week late is ordinary. A date in the *future* is refused, for the reason
 * §3.5 gives about an odometer reading dated 2031: nothing later corrects it,
 * and a receipt dated next March is one the workshop cannot explain.
 *
 * "Today" is the workshop's calendar day, not a UTC one. Between midnight and
 * 01:00 Swedish winter time the two differ, and a receipt written at 00:30
 * would otherwise be refused for being dated "tomorrow".
 */
function resolvePerformedOn(
  requested: string | undefined,
  now: Date = new Date(),
): string {
  const today = stockholmDate(now);
  if (requested === undefined) {
    return today;
  }
  if (requested > today) {
    throw fieldError('performedOn', PERFORMED_ON_IN_FUTURE);
  }
  return requested;
}

// --- Reads -------------------------------------------------------------------

export async function getWorkReceipt(
  db: Database,
  id: string,
): Promise<WorkReceiptDetail> {
  const record = await findWorkReceiptDetailRecord(db, id);
  if (record === null) {
    throw new NotFoundError(RECEIPT_NOT_FOUND);
  }
  return toWorkReceiptDetailDto(record);
}

export function getWorkReceipts(
  db: Database,
  options: ListWorkReceiptsOptions,
): Promise<WorkReceiptListResponse> {
  return listWorkReceipts(db, options);
}

/** Every revision of a work order's receipt, newest first. */
export async function getWorkOrderWorkReceipts(
  db: Database,
  workOrderId: string,
  options: { readonly limit: number; readonly cursor?: string | undefined },
): Promise<WorkReceiptListResponse> {
  const workOrder = await db.workOrder.findUnique({
    where: { id: workOrderId },
    select: { id: true },
  });
  if (workOrder === null) {
    throw new NotFoundError(WORK_ORDER_NOT_FOUND);
  }

  return listWorkReceipts(db, { ...options, workOrderId });
}

// --- Creation ----------------------------------------------------------------

const WORK_ORDER_FOR_RECEIPT_SELECT = {
  id: true,
  status: true,
  number: true,
  description: true,
  /** Who the job was assigned to — the mechanic the receipt names (§6.7a). */
  assignedUserId: true,
  lines: {
    select: {
      sortOrder: true,
      type: true,
      articleId: true,
      description: true,
      quantity: true,
      unit: true,
      unitPriceOre: true,
      discountOre: true,
      vatRateBps: true,
      // The SKU is **snapshotted** into the receipt line below, not joined at
      // render time as the service protocol does it (§4.2): §6.7a prints an
      // article number, and an SKU corrected next year must not change what a
      // customer's copy says the part was.
      article: { select: { sku: true } },
    },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.WorkOrderSelect;

type WorkOrderForReceipt = Prisma.WorkOrderGetPayload<{
  select: typeof WORK_ORDER_FOR_RECEIPT_SELECT;
}>;

async function loadWorkOrderForReceipt(
  tx: Prisma.TransactionClient,
  workOrderId: string,
): Promise<WorkOrderForReceipt> {
  const workOrder = await tx.workOrder.findUnique({
    where: { id: workOrderId },
    select: WORK_ORDER_FOR_RECEIPT_SELECT,
  });

  if (workOrder === null) {
    throw new NotFoundError(WORK_ORDER_NOT_FOUND);
  }

  // Unlike a quote, which may be written at any point in a job's life, a
  // receipt describes work that is **done** (§6.7a). `COMPLETED` is also the
  // status in which the order's lines are locked (§6.5), which is what makes
  // the snapshot below a snapshot of something that has stopped moving.
  if (workOrder.status !== 'COMPLETED') {
    throw new ConflictError(WORK_ORDER_NOT_COMPLETED, {
      details: { status: workOrder.status },
    });
  }
  if (workOrder.lines.length === 0) {
    throw new ConflictError(NO_LINES);
  }

  return workOrder;
}

/** Totals frozen from the lines being copied, summed the §3.3 way. */
function freezeTotals(lines: WorkOrderForReceipt['lines']): {
  netOre: number;
  vatOre: number;
  grossOre: number;
  roundingOre: number;
} {
  const computed = calculateWorkOrderTotals(
    lines.map((line) => ({
      unitPriceOre: ore(line.unitPriceOre),
      quantity: parseDecimal(toDecimalString(line.quantity)),
      vatRateBps: line.vatRateBps,
      discountOre: ore(line.discountOre),
    })),
  );

  const frozen = {
    netOre: computed.totals.netOre,
    vatOre: computed.totals.vatOre,
    grossOre: computed.totals.grossOre,
    roundingOre: computed.totals.roundingOre,
  };

  // A receipt **stores** its totals, so this is one of the two places a
  // document total has to fit a money column — `quotes/service.ts` has the
  // other, and the reasoning is identical: a work order may legitimately total
  // more than `int4` and reading one must keep working, while freezing one
  // cannot. Without this the request reached Postgres and came back as a 500.
  if (!isStorableTotal(Object.values(frozen))) {
    throw new ConflictError(
      'Arbetsorderns summa är för stor för att sparas på ett arbetskvitto. ' +
        'Dela upp arbetet på flera arbetsordrar.',
      { details: { grossOre: frozen.grossOre } },
    );
  }

  return frozen;
}

/**
 * The next revision number for a work order, counting from 1.
 *
 * **Every** receipt on an order takes the next one, not only a correction of a
 * finalised one — the bug `quotes/service.ts` records: creating a draft,
 * abandoning it and creating another would otherwise hit the
 * `(workOrderId, revision)` unique index and answer an unactionable `409`.
 */
async function nextRevision(
  tx: Prisma.TransactionClient,
  workOrderId: string,
): Promise<number> {
  const highest = await tx.workReceipt.findFirst({
    where: { workOrderId },
    select: { revision: true },
    orderBy: { revision: 'desc' },
  });
  return (highest?.revision ?? 0) + 1;
}

type CreateWorkReceiptOptions = {
  readonly workOrderId: string;
  readonly performedOn: string;
  readonly input: CreateWorkReceiptInput;
  readonly supersedesWorkReceiptId?: string | undefined;
};

/**
 * Creates a `DRAFT` from a completed work order's current lines.
 *
 * It starts without a number: §4.4 spends one when a document is finalised, so
 * an abandoned draft leaves no gap in the `AK-` series.
 */
async function createWorkReceiptInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  ipHash: string | null,
  options: CreateWorkReceiptOptions,
): Promise<WorkReceiptResponse> {
  const workOrder = await loadWorkOrderForReceipt(tx, options.workOrderId);
  const { input } = options;

  const created = await tx.workReceipt.create({
    data: {
      workOrderId: workOrder.id,
      revision: await nextRevision(tx, workOrder.id),
      performedOn: toDateColumn(options.performedOn),
      odometerKm: input.odometerKm,
      // **The work order's assigned mechanic**, and only the actor when the
      // order names nobody (§6.7a as amended, decision log 2026-12-21). The
      // document answers "who did this job", and the person issuing the
      // receipt is routinely not that person — an administrator writing up a
      // mechanic's work would otherwise sign it with their own name.
      performedByUserId: workOrder.assignedUserId ?? actorId,
      ...freezeTotals(workOrder.lines),
      ...(input.otherInfo === undefined ? {} : { otherInfo: input.otherInfo }),
      ...(input.nextServiceDueKm === undefined
        ? {}
        : { nextServiceDueKm: input.nextServiceDueKm }),
      ...(input.nextServiceDueDate === undefined
        ? {}
        : { nextServiceDueDate: toDateColumn(input.nextServiceDueDate) }),
      ...(options.supersedesWorkReceiptId === undefined
        ? {}
        : { supersedesWorkReceiptId: options.supersedesWorkReceiptId }),
      lines: {
        create: workOrder.lines.map((line) => ({
          sortOrder: line.sortOrder,
          type: line.type,
          articleId: line.articleId,
          articleSku: line.article?.sku ?? null,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unitPriceOre: line.unitPriceOre,
          discountOre: line.discountOre,
          vatRateBps: line.vatRateBps,
        })),
      },
    },
    select: { id: true },
  });

  const record = await loadWorkReceipt(tx, created.id);

  await writeAuditLog(tx, {
    userId: actorId,
    action: 'work_receipt.created',
    entityType: 'WorkReceipt',
    entityId: created.id,
    after: { ...auditSnapshot(record), workOrderId: workOrder.id },
    ipHash,
  });

  return loadWorkReceiptResponse(tx, created.id);
}

export async function createWorkReceipt(
  db: Database,
  actorId: string,
  ipHash: string | null,
  workOrderId: string,
  input: CreateWorkReceiptInput,
): Promise<WorkReceiptResponse> {
  // Resolved before the transaction opens: it is a clock reading and a
  // validation, not part of the atomic unit.
  const performedOn = resolvePerformedOn(input.performedOn);

  return db.$transaction((tx) =>
    createWorkReceiptInTransaction(tx, actorId, ipHash, {
      workOrderId,
      performedOn,
      input,
    }),
  );
}

// --- Editing a draft ---------------------------------------------------------

/**
 * Changes what a `DRAFT` still owns: the date, the odometer reading, the free
 * text and the next service.
 *
 * The status is checked with a `where`-clause compare-and-swap rather than a
 * read followed by an update: reading the status and then writing on the
 * strength of it is the check-then-act race CLAUDE.md's trap table names, and
 * here it would let an edit land on a receipt that was finalised in between —
 * which is precisely the immutability §6.7a requires.
 */
export async function updateWorkReceipt(
  db: Database,
  actorId: string,
  ipHash: string | null,
  id: string,
  input: UpdateWorkReceiptInput,
): Promise<WorkReceiptResponse> {
  if (input.performedOn !== undefined) {
    resolvePerformedOn(input.performedOn);
  }

  return db.$transaction(async (tx) => {
    const before = await loadWorkReceipt(tx, id);

    const result = await tx.workReceipt.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        ...(input.performedOn === undefined
          ? {}
          : { performedOn: toDateColumn(input.performedOn) }),
        ...(input.odometerKm === undefined
          ? {}
          : { odometerKm: input.odometerKm }),
        ...(input.otherInfo === undefined
          ? {}
          : { otherInfo: input.otherInfo }),
        ...(input.nextServiceDueKm === undefined
          ? {}
          : { nextServiceDueKm: input.nextServiceDueKm }),
        ...(input.nextServiceDueDate === undefined
          ? {}
          : {
              nextServiceDueDate:
                input.nextServiceDueDate === null
                  ? null
                  : toDateColumn(input.nextServiceDueDate),
            }),
      },
    });

    if (result.count === 0) {
      throw new ConflictError(NOT_A_DRAFT, {
        details: { status: before.status },
      });
    }

    const after = await loadWorkReceipt(tx, id);

    await writeAuditLog(tx, {
      userId: actorId,
      action: 'work_receipt.updated',
      entityType: 'WorkReceipt',
      entityId: id,
      before: auditSnapshot(before),
      after: auditSnapshot(after),
      ipHash,
    });

    return loadWorkReceiptResponse(tx, id);
  });
}

// --- Finalising --------------------------------------------------------------

export type FinaliseWorkReceiptContext = {
  readonly storageRoot: string;
  /**
   * Read outside the transaction by the route. Workshop details are
   * configuration rather than part of the atomic unit, and finalising already
   * holds its connection for the length of a render.
   */
  readonly workshop: WorkshopDetails;
};

/**
 * Renders, stores and finalises a receipt, in one transaction.
 *
 * **Why the render happens inside the transaction**, which is unusual enough
 * to be worth restating from `sendQuoteInTransaction`: the §4.4 number is
 * printed on the document and drawn from a sequence. Rendering outside means
 * either printing a number before it is committed — so a rollback leaves a PDF
 * claiming a number another receipt later takes — or committing the number
 * first, which leaves a `FINALISED` receipt with no document if the render
 * then fails. Neither is acceptable for a record a customer holds.
 *
 * A rollback after the file is written leaves an orphan on disk. That is inert
 * by construction: the number it is filed under is spent, so nothing is ever
 * filed at that path again, and no row references it.
 */
export async function finaliseWorkReceiptInTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  ipHash: string | null,
  id: string,
  context: FinaliseWorkReceiptContext,
): Promise<WorkReceiptResponse> {
  const before = await loadWorkReceipt(tx, id);

  if (before.status !== 'DRAFT') {
    throw new ConflictError(NOT_A_DRAFT, {
      details: { status: before.status },
    });
  }

  // The document's own copy of the customer and the vehicle — every field it
  // prints, not the summary the API returns. A document needs the address, the
  // organisation number and the VIN; a list does not.
  const workOrder = await tx.workOrder.findUnique({
    where: { id: before.workOrderId },
    select: {
      number: true,
      description: true,
      customer: {
        select: {
          name: true,
          orgNumber: true,
          address: true,
          phone: true,
          email: true,
        },
      },
      vehicle: {
        select: {
          registrationNumberDisplay: true,
          make: true,
          model: true,
          modelYear: true,
          vin: true,
        },
      },
    },
  });
  if (workOrder === null) {
    throw new NotFoundError(WORK_ORDER_NOT_FOUND);
  }

  // The mechanic named on the document is the one recorded on the receipt, not
  // the one finalising it: a draft written by the mechanic who did the job and
  // finalised by an administrator still names the mechanic. The **full** name
  // goes into the payload; the template prints the first name only (§6.7a).
  const mechanic = await tx.user.findUnique({
    where: { id: before.performedByUserId },
    select: { name: true },
  });
  if (mechanic === null) {
    throw new NotFoundError('Mekanikern kunde inte hittas.');
  }

  const generatedAt = new Date();
  // The Europe/Stockholm year, not `now()` in the database: a receipt
  // finalised at 00:30 on 1 January belongs to the year the workshop is in
  // (§3.6, §4.4).
  const year = Number(stockholmDate(generatedAt).slice(0, 4));
  const number = await nextDocumentNumber(
    tx,
    DOCUMENT_NUMBER_PREFIXES.WORK_RECEIPT,
    year,
  );

  const lines = await findWorkReceiptLineRecords(tx, id);
  const payload = buildWorkReceiptPayload({
    workReceipt: before,
    lines,
    number,
    performedOn: toLocalDate(before.performedOn),
    nextServiceDueDate: toIsoDateOrNull(before.nextServiceDueDate),
    generatedAt,
    workshop: context.workshop,
    customer: workOrder.customer,
    vehicle: workOrder.vehicle,
    mechanicName: mechanic.name,
    workOrder: {
      number: workOrder.number,
      description: workOrder.description,
    },
  });

  const bytes = await renderPdf(WorkReceiptDocument(payload));
  const stored = await storeDocumentFile(
    context.storageRoot,
    documentRelativePath(number, generatedAt),
    bytes,
  );

  const document = await tx.document.create({
    data: {
      type: 'WORK_RECEIPT',
      number,
      filePath: stored.relativePath,
      fileHashSha256: stored.fileHashSha256,
      sizeBytes: stored.sizeBytes,
      payloadJson: payload,
      generatedAt,
      generatedByUserId: actorId,
    },
    select: { id: true },
  });

  // A compare-and-swap on the status, so two simultaneous finalisations
  // produce one document and one `409` rather than two documents and two
  // numbers. The check above catches the sequential case; this catches the
  // concurrent one, which it cannot see.
  const updated = await tx.workReceipt.updateMany({
    where: { id, status: 'DRAFT' },
    data: {
      status: 'FINALISED',
      number,
      documentId: document.id,
      finalisedAt: generatedAt,
    },
  });

  if (updated.count === 0) {
    throw new ConflictError(NOT_A_DRAFT, {
      details: { status: before.status },
    });
  }

  const after = await loadWorkReceipt(tx, id);

  await writeAuditLog(tx, {
    userId: actorId,
    action: 'work_receipt.finalised',
    entityType: 'WorkReceipt',
    entityId: id,
    before: auditSnapshot(before),
    after: {
      ...auditSnapshot(after),
      documentNumber: number,
      fileHashSha256: stored.fileHashSha256,
      sizeBytes: stored.sizeBytes,
    },
    ipHash,
  });

  return loadWorkReceiptResponse(tx, id);
}

/** The workshop details a finalisation prints in its header. */
export function loadWorkshopDetails(db: Database): Promise<WorkshopDetails> {
  return getWorkshopDetails(db);
}

// --- Corrections -------------------------------------------------------------

/**
 * Creates the next revision of a receipt that has already been finalised.
 *
 * The new receipt snapshots the work order's lines **as they are now**, which
 * is the point: a correction exists because something about the job was wrong.
 * The old receipt is not touched, so the copy the customer holds and the
 * document it names both survive, exactly as §6.7a requires.
 *
 * `supersedesWorkReceiptId` carries a unique index, so two people correcting
 * the same receipt at once produce one revision and one `409` rather than a
 * version tree.
 */
export async function correctWorkReceipt(
  db: Database,
  actorId: string,
  ipHash: string | null,
  id: string,
  input: CreateWorkReceiptInput,
): Promise<WorkReceiptResponse> {
  const performedOn = resolvePerformedOn(input.performedOn);

  return db.$transaction(async (tx) => {
    const original = await loadWorkReceipt(tx, id);

    if (original.status === 'DRAFT') {
      throw new ConflictError(CANNOT_CORRECT_DRAFT, {
        details: { status: original.status },
      });
    }

    const existing = await tx.workReceipt.findUnique({
      where: { supersedesWorkReceiptId: id },
      select: { id: true },
    });
    if (existing !== null) {
      throw new ConflictError(ALREADY_CORRECTED, {
        details: { supersededBy: existing.id },
      });
    }

    // The revision comes from `nextRevision`, which counts the **order's**
    // receipts rather than adding one to this receipt's own number: a second,
    // independently created receipt on the same order has already taken a
    // place in that series.
    return createWorkReceiptInTransaction(tx, actorId, ipHash, {
      workOrderId: original.workOrderId,
      performedOn,
      input,
      supersedesWorkReceiptId: id,
    });
  });
}
