import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  stockholmDate,
  workOrderDetailSchema,
  workOrderResponseSchema,
  workReceiptDetailSchema,
  workReceiptListResponseSchema,
  workReceiptResponseSchema,
  type WorkReceiptResponse,
} from 'shared';
import { parseWorkReceiptPayload } from '../src/pdf/payload.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginAs, type Agent } from './helpers/auth.js';
import { jsonBody } from './helpers/http.js';
import { createStorageRoot } from './helpers/quotes.js';
import {
  completeWorkOrder,
  get,
  labourLine,
  partLine,
  patch,
  post,
  seedArticle,
  seedSubject,
} from './helpers/work-orders.js';

/**
 * Arbetskvitton end to end (PROJECT_SPEC.md §6.7a; B15.4, B15.6).
 *
 * Everything goes through the real API. Customers, vehicles and articles are
 * seeded through their own paths because B3, B4 and B6 already cover those,
 * and a receipt test failing because a vehicle could not be created tells
 * nobody anything about receipts.
 */

let harness: TestApp;
let storage: Awaited<ReturnType<typeof createStorageRoot>>;
let admin: Agent;
let mechanic: Agent;

beforeAll(async () => {
  storage = await createStorageRoot();
  harness = await createTestApp({ env: { STORAGE_PATH: storage.path } });
  admin = await loginAs(harness, { role: 'ADMIN' });
  mechanic = await loginAs(harness, { role: 'MECHANIC' });
}, 180_000);

afterAll(async () => {
  await harness.close();
  await storage.remove();
});

/**
 * A finished job: one labour line with a discount, one stocked part without.
 * The discount is on the fixture rather than in one test, because §3.3's
 * arithmetic has to hold through the snapshot, the frozen totals, the PDF and
 * the correction — not only where it is asserted.
 */
async function seedCompletedWorkOrder(
  options: {
    readonly discountOre?: number;
    readonly assignedUserId?: string;
  } = {},
): Promise<{ workOrderId: string; articleId: string }> {
  const subject = await seedSubject(harness);
  const articleId = await seedArticle(harness, admin.userId);

  const created = await post(harness, admin, '/api/work-orders', {
    vehicleId: subject.vehicleId,
    customerId: subject.customerId,
    description: 'Årlig service och bromsvätskebyte',
    ...(options.assignedUserId === undefined
      ? {}
      : { assignedUserId: options.assignedUserId }),
  }).expect(201);
  const workOrderId = workOrderResponseSchema.parse(jsonBody(created)).workOrder
    .id;

  await post(harness, admin, `/api/work-orders/${workOrderId}/lines`, {
    ...labourLine({ discountOre: options.discountOre ?? 20_000 }),
  }).expect(201);
  await post(harness, admin, `/api/work-orders/${workOrderId}/lines`, {
    ...partLine(articleId),
  }).expect(201);

  await completeWorkOrder(harness, admin, workOrderId);

  return { workOrderId, articleId };
}

async function createReceipt(
  workOrderId: string,
  body: Record<string, unknown> = { odometerKm: 84_200 },
  agent: Agent = admin,
): Promise<WorkReceiptResponse> {
  const response = await post(
    harness,
    agent,
    `/api/work-orders/${workOrderId}/work-receipts`,
    body,
  ).expect(201);
  return workReceiptResponseSchema.parse(jsonBody(response));
}

async function finalise(
  id: string,
  agent: Agent = admin,
): Promise<WorkReceiptResponse> {
  const response = await post(
    harness,
    agent,
    `/api/work-receipts/${id}/finalise`,
  ).expect(200);
  return workReceiptResponseSchema.parse(jsonBody(response));
}

describe('creating a draft (§6.7a)', () => {
  it('snapshots the completed order’s priced lines', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();

    const { workReceipt } = await createReceipt(workOrderId);

    expect(workReceipt.status).toBe('DRAFT');
    // §4.4: the number is spent on finalisation, so an abandoned draft leaves
    // no gap in the AK- series.
    expect(workReceipt.number).toBeNull();
    expect(workReceipt.revision).toBe(1);
    expect(workReceipt.lines).toHaveLength(2);
    expect(workReceipt.workOrderId).toBe(workOrderId);
  });

  it('carries the per-line discount and prices the line after it (§3.3)', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();

    const { workReceipt } = await createReceipt(workOrderId);
    const labour = workReceipt.lines.find((line) => line.type === 'LABOUR');

    // 895,00 × 1 = 895,00; less 200,00 = 695,00; VAT 25 % = 173,75.
    expect(labour?.discountOre).toBe(20_000);
    expect(labour?.totals.netOre).toBe(69_500);
    expect(labour?.totals.vatOre).toBe(17_375);
  });

  it('agrees with the work order’s own totals', async () => {
    // The owner's reason for putting the discount on the work-order line
    // rather than on the receipt: one `calculateLine`, so the order, any
    // offert and the receipt cannot disagree about what the job cost.
    const { workOrderId } = await seedCompletedWorkOrder();

    const order = workOrderDetailSchema.parse(
      jsonBody(
        await get(harness, admin, `/api/work-orders/${workOrderId}`).expect(
          200,
        ),
      ),
    );
    const { workReceipt } = await createReceipt(workOrderId);

    expect(workReceipt.totals.grossOre).toBe(order.totals.grossOre);
    expect(workReceipt.totals.netOre).toBe(order.totals.netOre);
    expect(workReceipt.totals.vatOre).toBe(order.totals.vatOre);
    expect(workReceipt.totals.roundingOre).toBe(order.totals.roundingOre);
  });

  it('snapshots the article number rather than joining to the article', async () => {
    const { workOrderId, articleId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    const before = workReceipt.lines.find((line) => line.type === 'PART');
    expect(before?.articleSku).toBeTypeOf('string');

    // The SKU is corrected in the catalogue afterwards. The handed-over
    // document must still say what it said (§4.2).
    await harness.app.prisma.article.update({
      where: { id: articleId },
      data: { sku: `CHANGED-${crypto.randomUUID()}` },
    });

    const reread = workReceiptDetailSchema.parse(
      jsonBody(
        await get(
          harness,
          admin,
          `/api/work-receipts/${workReceipt.id}`,
        ).expect(200),
      ),
    );

    expect(reread.lines.find((line) => line.type === 'PART')?.articleSku).toBe(
      before?.articleSku,
    );
  });

  it('defaults the performance date to the workshop’s today', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    expect(workReceipt.performedOn).toBe(stockholmDate(new Date()));
  });

  it('accepts a back-dated performance date', async () => {
    // The owner's case: the job was done on Friday and written up on Monday.
    const { workOrderId } = await seedCompletedWorkOrder();

    const { workReceipt } = await createReceipt(workOrderId, {
      odometerKm: 84_200,
      performedOn: '2026-12-18',
    });

    expect(workReceipt.performedOn).toBe('2026-12-18');
  });

  it('refuses a performance date in the future', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();

    const response = await post(
      harness,
      admin,
      `/api/work-orders/${workOrderId}/work-receipts`,
      { odometerKm: 84_200, performedOn: '2099-01-01' },
    ).expect(400);

    const body = apiErrorSchema.parse(jsonBody(response));
    expect(body.error.code).toBe('VALIDATION_FAILED');
  });

  it('refuses a receipt without an odometer reading', async () => {
    // §6.7a as amended 2026-12-21: the reading is required, because the
    // receipt doubles as the service record the next workshop reads it off.
    const { workOrderId } = await seedCompletedWorkOrder();

    await post(
      harness,
      admin,
      `/api/work-orders/${workOrderId}/work-receipts`,
      {},
    ).expect(400);
  });

  it('refuses a work order that is not completed', async () => {
    const subject = await seedSubject(harness);
    const created = await post(harness, admin, '/api/work-orders', {
      vehicleId: subject.vehicleId,
      customerId: subject.customerId,
      description: 'Pågående jobb',
    }).expect(201);
    const workOrderId = workOrderResponseSchema.parse(jsonBody(created))
      .workOrder.id;

    await post(harness, admin, `/api/work-orders/${workOrderId}/lines`, {
      ...labourLine(),
    }).expect(201);

    const response = await post(
      harness,
      admin,
      `/api/work-orders/${workOrderId}/work-receipts`,
      { odometerKm: 84_200 },
    ).expect(409);

    const body = apiErrorSchema.parse(jsonBody(response));
    expect(body.error.message).toContain('slutförd arbetsorder');
  });

  it('lets a mechanic create one, not only an administrator', async () => {
    // §6.7a: "Both administrators and mechanics may create one."
    // Nobody is assigned to this order, so the creator is the best available
    // answer to who did the work — see the test below for the case where the
    // order itself knows.
    const { workOrderId } = await seedCompletedWorkOrder();

    const { workReceipt } = await createReceipt(
      workOrderId,
      { odometerKm: 84_200 },
      mechanic,
    );

    expect(workReceipt.performedByUserId).toBe(mechanic.userId);
  });

  it('names the work order’s assigned mechanic, not the administrator who issued it', async () => {
    /*
     * §6.7a as amended 2026-12-21. An administrator prints the paperwork for
     * a job somebody else did — which is the normal division of work in a
     * small workshop — and the receipt used to name the administrator,
     * because `performedByUserId` was taken from the session. The work order
     * already records who did it.
     */
    const { workOrderId } = await seedCompletedWorkOrder({
      assignedUserId: mechanic.userId,
    });

    const { workReceipt } = await createReceipt(
      workOrderId,
      { odometerKm: 84_200 },
      admin,
    );

    expect(workReceipt.performedByUserId).toBe(mechanic.userId);
  });

  it('refuses an unauthenticated caller', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    await supertest(harness.app.server)
      .get(`/api/work-receipts/${workReceipt.id}`)
      .expect(401);
  });
});

describe('editing a draft', () => {
  it('changes the date, the reading, the free text and the next service', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    const response = await patch(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}`,
      {
        performedOn: '2026-12-18',
        odometerKm: 84_500,
        otherInfo: 'Bromsbeläggen fram är till ca 40 %.',
        nextServiceDueKm: 99_200,
        nextServiceDueDate: '2027-12-18',
      },
    ).expect(200);

    const updated = workReceiptResponseSchema.parse(jsonBody(response));
    expect(updated.workReceipt.performedOn).toBe('2026-12-18');
    expect(updated.workReceipt.odometerKm).toBe(84_500);
    expect(updated.workReceipt.otherInfo).toContain('Bromsbeläggen');
    expect(updated.workReceipt.nextServiceDueKm).toBe(99_200);
    expect(updated.workReceipt.nextServiceDueDate).toBe('2027-12-18');
  });

  it('clears an optional field when it is sent as null', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId, {
      odometerKm: 84_200,
      nextServiceDueKm: 99_200,
    });

    const response = await patch(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}`,
      { nextServiceDueKm: null },
    ).expect(200);

    expect(
      workReceiptResponseSchema.parse(jsonBody(response)).workReceipt
        .nextServiceDueKm,
    ).toBeNull();
  });

  it('leaves untouched fields alone — a PATCH is not a replace', async () => {
    // CLAUDE.md's Zod 4 trap: an update schema derived from a create schema
    // with defaults re-applies them on every PATCH. The update contract is
    // built from bare fields precisely so this holds.
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId, {
      odometerKm: 84_200,
      performedOn: '2026-12-18',
      otherInfo: 'Står kvar.',
    });

    const response = await patch(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}`,
      { odometerKm: 84_900 },
    ).expect(200);

    const after = workReceiptResponseSchema.parse(jsonBody(response));
    expect(after.workReceipt.performedOn).toBe('2026-12-18');
    expect(after.workReceipt.otherInfo).toBe('Står kvar.');
  });
});

describe('finalising (§4.4, §8.3)', () => {
  it('spends an AK- number, renders the PDF and freezes the record', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    const { workReceipt: finalised } = await finalise(workReceipt.id);

    expect(finalised.status).toBe('FINALISED');
    expect(finalised.number).toMatch(/^AK-\d{4}-\d{4}$/);
    expect(finalised.documentId).toBeTypeOf('string');
    expect(finalised.finalisedAt).toBeTypeOf('string');
  });

  it('writes a Document whose payload reconstructs the receipt', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const { workReceipt: finalised } = await finalise(workReceipt.id);

    const document = await harness.app.prisma.document.findUniqueOrThrow({
      where: { id: finalised.documentId ?? '' },
    });

    expect(document.type).toBe('WORK_RECEIPT');
    expect(document.number).toBe(finalised.number);
    expect(document.fileHashSha256).toHaveLength(64);

    // Parsed, not cast: a `Json` column is a boundary even when both ends are
    // ours (CLAUDE.md).
    const payload = parseWorkReceiptPayload(document.payloadJson);
    expect(payload.number).toBe(finalised.number);
    expect(payload.totals.grossOre).toBe(finalised.totals.grossOre);
    expect(payload.odometerKm).toBe(finalised.odometerKm);
    expect(payload.performedOn).toBe(finalised.performedOn);
  });

  it('serves the stored file through the document route', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const { workReceipt: finalised } = await finalise(workReceipt.id);

    const response = await get(
      harness,
      admin,
      `/api/documents/${finalised.documentId ?? ''}/file`,
    ).expect(200);

    expect(response.headers['content-type']).toContain('application/pdf');
  });

  it('refuses to finalise twice', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    await finalise(workReceipt.id);

    await post(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}/finalise`,
    ).expect(409);
  });

  it('replays a finalisation carrying the same Idempotency-Key', async () => {
    // §8.1: a double-tapped *Slutför* must give the user the answer they
    // already earned, not a 409 about their own retry — and must not spend a
    // second AK- number or write a second document.
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const key = `finalise-${crypto.randomUUID()}`;

    const first = workReceiptResponseSchema.parse(
      jsonBody(
        await post(
          harness,
          admin,
          `/api/work-receipts/${workReceipt.id}/finalise`,
        )
          .set('idempotency-key', key)
          .expect(200),
      ),
    );
    const replay = workReceiptResponseSchema.parse(
      jsonBody(
        await post(
          harness,
          admin,
          `/api/work-receipts/${workReceipt.id}/finalise`,
        )
          .set('idempotency-key', key)
          .expect(200),
      ),
    );

    expect(replay.workReceipt.number).toBe(first.workReceipt.number);
    expect(replay.workReceipt.documentId).toBe(first.workReceipt.documentId);

    const documents = await harness.app.prisma.document.count({
      where: { number: first.workReceipt.number ?? '' },
    });
    expect(documents).toBe(1);
  });

  it('refuses to edit a finalised receipt', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    await finalise(workReceipt.id);

    const response = await patch(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}`,
      { otherInfo: 'För sent.' },
    ).expect(409);

    const body = apiErrorSchema.parse(jsonBody(response));
    expect(body.error.message).toContain('rättelse');
  });

  it('draws consecutive numbers from the AK sequence', async () => {
    // §4.4: a Postgres sequence inside the transaction, never
    // `SELECT MAX(number) + 1`. Consecutive rather than merely distinct,
    // because a gap is what a retried number would look like.
    const first = await seedCompletedWorkOrder();
    const second = await seedCompletedWorkOrder();

    const a = await finalise(
      (await createReceipt(first.workOrderId)).workReceipt.id,
    );
    const b = await finalise(
      (await createReceipt(second.workOrderId)).workReceipt.id,
    );

    const ordinal = (number: string | null): number =>
      Number((number ?? '').slice(-4));

    expect(ordinal(b.workReceipt.number)).toBe(
      ordinal(a.workReceipt.number) + 1,
    );
  });
});

describe('corrections (§6.7a)', () => {
  it('creates a new revision pointing back at the one it replaces', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const { workReceipt: finalised } = await finalise(workReceipt.id);

    const response = await post(
      harness,
      admin,
      `/api/work-receipts/${finalised.id}/correct`,
      { odometerKm: 84_600 },
    ).expect(201);

    const corrected = workReceiptResponseSchema.parse(jsonBody(response));
    expect(corrected.workReceipt.id).not.toBe(finalised.id);
    expect(corrected.workReceipt.revision).toBe(2);
    expect(corrected.workReceipt.supersedesWorkReceiptId).toBe(finalised.id);
    expect(corrected.workReceipt.status).toBe('DRAFT');
  });

  it('leaves the corrected receipt and its document intact', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const { workReceipt: finalised } = await finalise(workReceipt.id);

    await post(harness, admin, `/api/work-receipts/${finalised.id}/correct`, {
      odometerKm: 84_600,
    }).expect(201);

    const reread = workReceiptDetailSchema.parse(
      jsonBody(
        await get(harness, admin, `/api/work-receipts/${finalised.id}`).expect(
          200,
        ),
      ),
    );

    expect(reread.status).toBe('FINALISED');
    expect(reread.number).toBe(finalised.number);
    expect(reread.documentId).toBe(finalised.documentId);
  });

  it('refuses a second correction of the same receipt', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    const { workReceipt: finalised } = await finalise(workReceipt.id);

    await post(harness, admin, `/api/work-receipts/${finalised.id}/correct`, {
      odometerKm: 84_600,
    }).expect(201);

    await post(harness, admin, `/api/work-receipts/${finalised.id}/correct`, {
      odometerKm: 84_700,
    }).expect(409);
  });

  it('refuses to correct a draft', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);

    const response = await post(
      harness,
      admin,
      `/api/work-receipts/${workReceipt.id}/correct`,
      { odometerKm: 84_600 },
    ).expect(409);

    const body = apiErrorSchema.parse(jsonBody(response));
    expect(body.error.message).toContain('utkast');
  });
});

describe('reading', () => {
  it('lists a work order’s receipts, newest first', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const first = await createReceipt(workOrderId);
    await finalise(first.workReceipt.id);
    await post(
      harness,
      admin,
      `/api/work-receipts/${first.workReceipt.id}/correct`,
      { odometerKm: 84_600 },
    ).expect(201);

    const response = await get(
      harness,
      admin,
      `/api/work-orders/${workOrderId}/work-receipts`,
    ).expect(200);

    const list = workReceiptListResponseSchema.parse(jsonBody(response));
    expect(list.data).toHaveLength(2);
    expect(list.data[0]?.revision).toBe(2);
  });

  it('filters the global list by status', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    await finalise(workReceipt.id);

    const response = await get(
      harness,
      admin,
      '/api/work-receipts?status=FINALISED&limit=50',
    ).expect(200);

    const list = workReceiptListResponseSchema.parse(jsonBody(response));
    expect(list.data.every((item) => item.status === 'FINALISED')).toBe(true);
    expect(list.data.some((item) => item.id === workReceipt.id)).toBe(true);
  });

  it('answers 404 for an unknown receipt', async () => {
    await get(
      harness,
      admin,
      `/api/work-receipts/${crypto.randomUUID()}`,
    ).expect(404);
  });
});

describe('the audit log (§4.2)', () => {
  it('records creation and finalisation', async () => {
    const { workOrderId } = await seedCompletedWorkOrder();
    const { workReceipt } = await createReceipt(workOrderId);
    await finalise(workReceipt.id);

    const rows = await harness.app.prisma.auditLog.findMany({
      where: { entityType: 'WorkReceipt', entityId: workReceipt.id },
      select: { action: true },
    });

    expect(rows.map((row) => row.action).sort()).toEqual([
      'work_receipt.created',
      'work_receipt.finalised',
    ]);
  });
});
