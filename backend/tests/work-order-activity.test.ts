import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  workOrderActivityResponseSchema,
  workOrderResponseSchema,
  type WorkOrderActivityEntry,
  type WorkOrderDetail,
} from 'shared';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginAs, type Agent } from './helpers/auth.js';
import { jsonBody } from './helpers/http.js';
import {
  del,
  get,
  labourLine,
  patch,
  post,
  seedSubject,
} from './helpers/work-orders.js';

/** F13.1.6 — what happened to one work order, without the audit log itself. */
describe('work order activity', () => {
  let harness: TestApp;
  let admin: Agent;
  let mechanic: Agent;

  beforeAll(async () => {
    harness = await createTestApp();
    admin = await loginAs(harness, { role: 'ADMIN' });
    mechanic = await loginAs(harness, { role: 'MECHANIC' });
  });

  afterAll(async () => {
    await harness.close();
  });

  type Write = ReturnType<typeof post>;

  async function write(request: Write): Promise<WorkOrderDetail> {
    const response = await request;
    expect(response.status, response.text).toBeLessThan(300);
    return workOrderResponseSchema.parse(jsonBody(response)).workOrder;
  }

  async function createOrder(): Promise<WorkOrderDetail> {
    const subject = await seedSubject(harness);
    return write(
      post(harness, admin, '/api/work-orders', {
        ...subject,
        description: 'Stor service',
      }),
    );
  }

  function addLine(id: string, description: string): Promise<WorkOrderDetail> {
    return write(
      post(
        harness,
        admin,
        `/api/work-orders/${id}/lines`,
        labourLine({ description }),
      ),
    );
  }

  function lineId(order: WorkOrderDetail, description: string): string {
    const line = order.lines.find((entry) => entry.description === description);
    if (line === undefined) {
      throw new Error(`No line called ${description}`);
    }
    return line.id;
  }

  async function activity(
    id: string,
    query = '',
  ): Promise<{ data: WorkOrderActivityEntry[]; nextCursor: string | null }> {
    const response = await get(
      harness,
      mechanic,
      `/api/work-orders/${id}/activity${query}`,
    );
    expect(response.status, response.text).toBe(200);
    return workOrderActivityResponseSchema.parse(jsonBody(response));
  }

  it('tells what happened, newest first, and who did it', async () => {
    const order = await createOrder();
    const path = `/api/work-orders/${order.id}`;
    const withLine = await addLine(order.id, 'Oljebyte');
    await write(
      patch(
        harness,
        mechanic,
        `${path}/lines/${lineId(withLine, 'Oljebyte')}`,
        { quantity: '3', unitPriceOre: 91_000 },
      ),
    );
    const two = await addLine(order.id, 'Bromsar');
    const reordered = await write(
      post(harness, admin, `${path}/lines/reorder`, {
        lineIds: two.lines.map((line) => line.id).toReversed(),
      }),
    );
    const edited = await write(
      patch(harness, admin, path, {
        description: 'Liten service',
        internalNote: 'Kunden ringer själv',
        version: reordered.version,
      }),
    );
    await write(
      post(harness, admin, `${path}/status`, {
        status: 'IN_PROGRESS',
        version: edited.version,
      }),
    );

    const { data, nextCursor } = await activity(order.id);

    expect(nextCursor).toBeNull();
    expect(data).toHaveLength(7);
    expect(data).toMatchObject([
      {
        type: 'STATUS_CHANGED',
        from: 'DRAFT',
        to: 'IN_PROGRESS',
        user: { id: admin.userId },
      },
      {
        type: 'UPDATED',
        fields: ['description', 'internalNote'],
        user: { id: admin.userId },
      },
      { type: 'LINES_REORDERED', user: { id: admin.userId } },
      {
        type: 'LINE_ADDED',
        description: 'Bromsar',
        user: { id: admin.userId },
      },
      {
        type: 'LINE_UPDATED',
        description: 'Oljebyte',
        fields: ['quantity', 'unitPriceOre'],
        user: { id: mechanic.userId },
      },
      {
        type: 'LINE_ADDED',
        description: 'Oljebyte',
        user: { id: admin.userId },
      },
      { type: 'CREATED', user: { id: admin.userId } },
    ]);
  });

  it('keeps the whole story of a line that has been removed', async () => {
    const order = await createOrder();
    const other = await createOrder();
    const path = `/api/work-orders/${order.id}`;
    const removed = lineId(await addLine(order.id, 'Tändstift'), 'Tändstift');
    await write(
      patch(harness, admin, `${path}/lines/${removed}`, { quantity: '4' }),
    );
    await write(del(harness, admin, `${path}/lines/${removed}`));
    // Another order's removed line, inside the same minute.
    const foreign = lineId(await addLine(other.id, 'Kylare'), 'Kylare');
    await write(
      del(harness, admin, `/api/work-orders/${other.id}/lines/${foreign}`),
    );

    const { data } = await activity(order.id);

    expect(data.map((entry) => entry.type)).toEqual([
      'LINE_REMOVED',
      'LINE_UPDATED',
      'LINE_ADDED',
      'CREATED',
    ]);
    expect(JSON.stringify(data)).not.toContain('Kylare');
  });

  it('never sends the log itself, an address hash, a note or a price', async () => {
    const order = await createOrder();
    const path = `/api/work-orders/${order.id}`;
    await addLine(order.id, 'Oljebyte');
    const withLine = await write(
      patch(harness, admin, path, {
        internalNote: 'Hemlig anteckning',
        version: 1,
      }),
    );
    expect(withLine.internalNote).toBe('Hemlig anteckning');
    const logged = await harness.app.prisma.auditLog.findFirstOrThrow({
      where: { entityId: order.id },
    });
    expect(logged.ipHash).not.toBeNull();
    expect(JSON.stringify(logged)).not.toContain('Hemlig anteckning');

    const { text } = await get(harness, mechanic, `${path}/activity`);

    expect(text).not.toMatch(/ipHash|beforeJson|afterJson|Hemlig|89500/);
    expect(text).not.toContain(logged.ipHash);
  });

  it('pages through the entries without repeating or missing one', async () => {
    const order = await createOrder();
    for (const name of ['A', 'B', 'C', 'D']) {
      await addLine(order.id, name);
    }

    const all = (await activity(order.id)).data.map((entry) => entry.id);
    const first = await activity(order.id, '?limit=3');
    const second = await activity(
      order.id,
      `?limit=3&cursor=${first.nextCursor ?? ''}`,
    );

    expect(all).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect([...first.data, ...second.data].map((entry) => entry.id)).toEqual(
      all,
    );
  });

  it('reads a row an older version wrote without failing', async () => {
    const order = await createOrder();
    await harness.app.prisma.auditLog.create({
      data: {
        action: 'work_order.status_changed',
        entityType: 'WorkOrder',
        entityId: order.id,
      },
    });
    await harness.app.prisma.auditLog.create({
      data: {
        action: 'work_order.something_new',
        entityType: 'WorkOrder',
        entityId: order.id,
      },
    });

    const { data } = await activity(order.id);

    expect(data.map((entry) => entry.type)).toEqual(['UPDATED', 'CREATED']);
    expect(data[0]?.user).toBeNull();
  });

  it('answers 404 for an order that does not exist', async () => {
    await get(
      harness,
      mechanic,
      '/api/work-orders/01890000-0000-7000-8000-000000000000/activity',
    ).expect(404);
  });

  it('refuses a caller who is not signed in', async () => {
    const order = await createOrder();
    await supertest(harness.app.server)
      .get(`/api/work-orders/${order.id}/activity`)
      .expect(401);
  });
});
