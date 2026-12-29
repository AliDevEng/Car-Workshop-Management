import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checklistTemplateResponseSchema,
  publicWorkshopInfoSchema,
  quoteResponseSchema,
  serviceProtocolResponseSchema,
  settingsResponseSchema,
  workOrderResponseSchema,
  workReceiptResponseSchema,
} from 'shared';
import { findDocumentWithPayload } from '../src/modules/documents/repository.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginAs, type Agent } from './helpers/auth.js';
import { jsonBody } from './helpers/http.js';
import { extractPdfTextNormalised } from './helpers/pdf-text.js';
import { createStorageRoot } from './helpers/quotes.js';
import {
  completeWorkOrder,
  get,
  labourLine,
  patch,
  post,
  seedSubject,
} from './helpers/work-orders.js';

/**
 * B16 — company details and special days (PROJECT_SPEC.md §6.9).
 *
 * The point of the first block is propagation: an administrator saves once, and
 * every document issued afterwards carries the new details, while one issued
 * before is a record and does not move.
 */

let harness: TestApp;
let storage: Awaited<ReturnType<typeof createStorageRoot>>;
let admin: Agent;

beforeAll(async () => {
  storage = await createStorageRoot();
  harness = await createTestApp({ env: { STORAGE_PATH: storage.path } });
  admin = await loginAs(harness, { role: 'ADMIN' });
}, 180_000);

afterAll(async () => {
  await harness.close();
  await storage.remove();
});

const NEW_DETAILS = {
  name: 'Nya Verkstaden AB',
  orgNumber: '559999-8888',
  address: 'Provgatan 42',
  postalCode: '222 33',
  city: 'Lund',
  phone: '+46 46 12 34 56',
  secondaryPhone: null,
  email: 'kontakt@nyaverkstaden.se',
};

const PRINTED = [
  NEW_DETAILS.name,
  NEW_DETAILS.orgNumber,
  NEW_DETAILS.address,
  `${NEW_DETAILS.postalCode} ${NEW_DETAILS.city}`,
  NEW_DETAILS.phone,
  NEW_DETAILS.email,
];

async function completedWorkOrder(): Promise<string> {
  const subject = await seedSubject(harness);
  const created = await post(harness, admin, '/api/work-orders', {
    vehicleId: subject.vehicleId,
    customerId: subject.customerId,
    description: 'Årlig service',
  }).expect(201);
  const { id } = workOrderResponseSchema.parse(jsonBody(created)).workOrder;
  await post(harness, admin, `/api/work-orders/${id}/lines`, {
    ...labourLine(),
  }).expect(201);
  await completeWorkOrder(harness, admin, id);
  return id;
}

async function sendQuote(workOrderId: string): Promise<string> {
  const draft = quoteResponseSchema.parse(
    jsonBody(
      await post(
        harness,
        admin,
        `/api/work-orders/${workOrderId}/quotes`,
        {},
      ).expect(201),
    ),
  );
  const sent = quoteResponseSchema.parse(
    jsonBody(
      await post(harness, admin, `/api/quotes/${draft.quote.id}/send`).expect(
        200,
      ),
    ),
  );
  return sent.quote.documentId ?? '';
}

async function finaliseProtocol(workOrderId: string): Promise<string> {
  const { template } = checklistTemplateResponseSchema.parse(
    jsonBody(
      await post(harness, admin, '/api/checklist-templates', {
        serviceType: 'SERVICE_A',
        name: `Kontroll ${crypto.randomUUID()}`,
        items: [{ key: 'brakes', label: 'Bromsar' }],
      }).expect(201),
    ),
  );
  const draft = serviceProtocolResponseSchema.parse(
    jsonBody(
      await post(
        harness,
        admin,
        `/api/work-orders/${workOrderId}/service-protocols`,
        {
          checklistTemplateId: template.id,
          odometerKm: 84_200,
          checklist: [{ key: 'brakes', label: 'Bromsar', result: 'OK' }],
        },
      ).expect(201),
    ),
  );
  const finalised = serviceProtocolResponseSchema.parse(
    jsonBody(
      await post(
        harness,
        admin,
        `/api/service-protocols/${draft.protocol.id}/finalise`,
      ).expect(200),
    ),
  );
  return finalised.protocol.documentId ?? '';
}

async function finaliseReceipt(workOrderId: string): Promise<string> {
  const draft = workReceiptResponseSchema.parse(
    jsonBody(
      await post(
        harness,
        admin,
        `/api/work-orders/${workOrderId}/work-receipts`,
        { odometerKm: 84_200 },
      ).expect(201),
    ),
  );
  const finalised = workReceiptResponseSchema.parse(
    jsonBody(
      await post(
        harness,
        admin,
        `/api/work-receipts/${draft.workReceipt.id}/finalise`,
      ).expect(200),
    ),
  );
  return finalised.workReceipt.documentId ?? '';
}

async function storedDocument(id: string) {
  const document = await findDocumentWithPayload(harness.app.prisma, id);
  if (document === null) {
    throw new Error(`no document ${id}`);
  }
  const bytes = await readFile(path.join(storage.path, document.filePath));
  return {
    payload: JSON.stringify(document.payloadJson),
    sha256: document.fileHashSha256,
    fileSha256: createHash('sha256').update(bytes).digest('hex'),
    text: extractPdfTextNormalised(bytes),
  };
}

describe('saved details reach issued documents (B16.1)', () => {
  it('prints them on every new PDF and leaves earlier ones alone', async () => {
    const earlierId = await sendQuote(await completedWorkOrder());
    const earlier = await storedDocument(earlierId);

    await patch(harness, admin, '/api/settings', {
      workshop: NEW_DETAILS,
    }).expect(200);

    const workOrderId = await completedWorkOrder();
    const documentIds = [
      await sendQuote(workOrderId),
      await finaliseProtocol(workOrderId),
      await finaliseReceipt(workOrderId),
    ];

    for (const id of documentIds) {
      const { text } = await storedDocument(id);
      for (const value of PRINTED) {
        expect(text).toContain(value);
      }
    }
    expect(await storedDocument(earlierId)).toEqual(earlier);
    expect(earlier.fileSha256).toBe(earlier.sha256);
    expect(earlier.text).not.toContain(NEW_DETAILS.address);
  }, 120_000);
});

const CHRISTMAS = {
  date: '2027-12-24',
  name: 'Julafton',
  opensAt: null,
  closesAt: null,
};

async function publicInfo() {
  const response = await supertest(harness.app.server)
    .get('/api/public/workshop')
    .expect(200);
  return publicWorkshopInfoSchema.parse(jsonBody(response));
}

describe('special days (B16.2)', () => {
  it('starts empty, is published when added and gone when removed', async () => {
    expect((await publicInfo()).specialDays).toEqual([]);

    const saved = settingsResponseSchema.parse(
      jsonBody(
        await patch(harness, admin, '/api/settings', {
          specialDays: [CHRISTMAS],
        }).expect(200),
      ),
    );
    expect(saved.specialDays).toEqual([CHRISTMAS]);
    expect(saved.updatedAt.specialDays).not.toBeNull();
    expect((await publicInfo()).specialDays).toEqual([CHRISTMAS]);

    await patch(harness, admin, '/api/settings', { specialDays: [] }).expect(
      200,
    );
    expect((await publicInfo()).specialDays).toEqual([]);
  });

  it('refuses a save built on a stale read', async () => {
    const current = settingsResponseSchema.parse(
      jsonBody(await get(harness, admin, '/api/settings').expect(200)),
    );
    const body = {
      specialDays: [CHRISTMAS],
      expectedUpdatedAt: { specialDays: current.updatedAt.specialDays },
    };

    await patch(harness, admin, '/api/settings', body).expect(200);
    await patch(harness, admin, '/api/settings', body).expect(409);
  });

  it('is ADMIN-only', async () => {
    const mechanic = await loginAs(harness, { role: 'MECHANIC' });
    await patch(harness, mechanic, '/api/settings', {
      specialDays: [],
    }).expect(403);
  });

  it('audits the change with before and after', async () => {
    await patch(harness, admin, '/api/settings', { specialDays: [] }).expect(
      200,
    );
    await patch(harness, admin, '/api/settings', {
      specialDays: [CHRISTMAS],
    }).expect(200);

    const entry = await harness.app.prisma.auditLog.findFirst({
      where: { action: 'settings.updated' },
      orderBy: { at: 'desc' },
    });
    expect(
      settingsResponseSchema.parse(entry?.beforeJson).specialDays,
    ).toEqual([]);
    expect(settingsResponseSchema.parse(entry?.afterJson).specialDays).toEqual([
      CHRISTMAS,
    ]);
  });
});
