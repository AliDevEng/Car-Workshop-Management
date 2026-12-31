import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACTIVE_WORK_ORDERS,
  ACTIVE_WORK_ORDER_STATUSES,
  apiErrorSchema,
  dashboardSchema,
  workOrderListResponseSchema,
  type WorkOrderListItem,
  type WorkOrderStatus,
} from 'shared';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginAs, seedUser, type Agent } from './helpers/auth.js';
import { jsonBody } from './helpers/http.js';
import { get, seedSubject, type SeededSubject } from './helpers/work-orders.js';

/**
 * F13.1.5 — the order list filters in the database, so what it shows is
 * complete however many orders the workshop has written since.
 *
 * Rows are inserted directly: the tests need more orders than one page holds
 * and creation times the API does not let anyone choose.
 */
describe('the filtered work order list', () => {
  let harness: TestApp;
  let agent: Agent;
  let subject: SeededSubject;

  beforeAll(async () => {
    harness = await createTestApp();
    agent = await loginAs(harness, { role: 'MECHANIC' });
    subject = await seedSubject(harness);
  });

  afterAll(async () => {
    await harness.close();
  });

  async function insertOrder(
    data: {
      readonly status?: WorkOrderStatus;
      readonly createdAt?: string;
      readonly assignedUserId?: string;
      readonly vehicleId?: string;
    } = {},
  ): Promise<string> {
    const order = await harness.app.prisma.workOrder.create({
      data: {
        ...subject,
        description: 'Service',
        ...data,
      },
      select: { id: true },
    });
    return order.id;
  }

  async function page(
    query: string,
  ): Promise<{ data: WorkOrderListItem[]; nextCursor: string | null }> {
    const response = await get(harness, agent, `/api/work-orders?${query}`);
    expect(response.status).toBe(200);
    return workOrderListResponseSchema.parse(jsonBody(response));
  }

  /** Every id behind a filter, by following the cursor to the end. */
  async function everyId(query: string): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const next = await page(
        cursor === null ? query : `${query}&cursor=${cursor}`,
      );
      ids.push(...next.data.map((order) => order.id));
      cursor = next.nextCursor;
    } while (cursor !== null);
    return ids;
  }

  describe('active work', () => {
    it('finds active orders older than the newest hundred', async () => {
      const mechanic = await seedUser(harness);
      const assignedUserId = mechanic.id;
      const active = [];
      for (const status of ACTIVE_WORK_ORDER_STATUSES) {
        active.push(await insertOrder({ status, assignedUserId }));
      }
      await harness.app.prisma.workOrder.createMany({
        data: Array.from({ length: 130 }, (_, index) => ({
          ...subject,
          description: 'Service',
          assignedUserId,
          status: index % 5 === 0 ? 'CANCELLED' : 'COMPLETED',
        })),
      });

      const found = await page(
        `status=${ACTIVE_WORK_ORDERS}&assignedUserId=${assignedUserId}`,
      );

      expect(found.data.map((order) => order.id)).toEqual(active.toReversed());
      expect(found.nextCursor).toBeNull();
    });

    it('holds as many orders as the start page counts', async () => {
      const ids = await everyId(`status=${ACTIVE_WORK_ORDERS}&limit=2`);
      const dashboard = dashboardSchema.parse(
        jsonBody(await get(harness, agent, '/api/dashboard')),
      );

      expect(ids.length).toBeGreaterThan(0);
      expect(ids).toHaveLength(dashboard.activeWorkOrderCount);
    });

    it('refuses a status that does not exist', async () => {
      const response = await get(
        harness,
        agent,
        '/api/work-orders?status=OPEN',
      );
      expect(response.status).toBe(400);
      expect(apiErrorSchema.parse(jsonBody(response)).error.code).toBe(
        'VALIDATION_FAILED',
      );
    });
  });

  describe('pagination', () => {
    it('returns each of more than a hundred orders exactly once', async () => {
      const { vehicleId } = await seedSubject(harness);
      await harness.app.prisma.workOrder.createMany({
        data: Array.from({ length: 125 }, () => ({
          ...subject,
          vehicleId,
          description: 'Service',
        })),
      });

      const ids = await everyId(`vehicleId=${vehicleId}&limit=25`);

      expect(ids).toHaveLength(125);
      expect(new Set(ids).size).toBe(125);
    });

    it('skips nothing when the last order of a page leaves the filter', async () => {
      const { vehicleId } = await seedSubject(harness);
      const query = `status=${ACTIVE_WORK_ORDERS}&vehicleId=${vehicleId}&limit=2`;
      const first = await insertOrder({ vehicleId });
      const second = await insertOrder({ vehicleId });
      const third = await insertOrder({ vehicleId });
      const fourth = await insertOrder({ vehicleId });

      const newest = await page(query);
      expect(newest.data.map((order) => order.id)).toEqual([fourth, third]);

      // Somebody finishes the order the cursor points at.
      await harness.app.prisma.workOrder.update({
        where: { id: third },
        data: { status: 'COMPLETED' },
      });

      const next = await page(`${query}&cursor=${newest.nextCursor ?? ''}`);
      expect(next.data.map((order) => order.id)).toEqual([second, first]);
    });

    it('continues after the last order of a page has been deleted', async () => {
      const { vehicleId } = await seedSubject(harness);
      const query = `vehicleId=${vehicleId}&limit=1`;
      const older = await insertOrder({ vehicleId });
      const draft = await insertOrder({ vehicleId });

      const newest = await page(query);
      await harness.app.prisma.workOrder.delete({ where: { id: draft } });

      const next = await page(`${query}&cursor=${newest.nextCursor ?? ''}`);
      expect(next.data.map((order) => order.id)).toEqual([older]);
    });
  });

  describe('the creation date', () => {
    async function ordersCreated(
      instants: readonly string[],
      dates: string,
    ): Promise<string[]> {
      const { vehicleId } = await seedSubject(harness);
      for (const createdAt of instants) {
        await insertOrder({ vehicleId, createdAt });
      }
      const found = await page(`vehicleId=${vehicleId}&${dates}`);
      return found.data.map((order) => order.createdAt).sort();
    }

    // The day is 23 hours long: it starts in winter time and ends in summer time.
    it('is a Swedish day when summer time begins', async () => {
      const found = await ordersCreated(
        [
          '2026-03-28T22:59:59.999Z',
          '2026-03-28T23:00:00.000Z',
          '2026-03-29T21:59:59.999Z',
          '2026-03-29T22:00:00.000Z',
        ],
        'createdFrom=2026-03-29&createdTo=2026-03-29',
      );
      expect(found).toEqual([
        '2026-03-28T23:00:00.000Z',
        '2026-03-29T21:59:59.999Z',
      ]);
    });

    // And 25 hours here.
    it('is a Swedish day when winter time begins', async () => {
      const found = await ordersCreated(
        [
          '2026-10-24T21:59:59.999Z',
          '2026-10-24T22:00:00.000Z',
          '2026-10-25T22:59:59.999Z',
          '2026-10-25T23:00:00.000Z',
        ],
        'createdFrom=2026-10-25&createdTo=2026-10-25',
      );
      expect(found).toEqual([
        '2026-10-24T22:00:00.000Z',
        '2026-10-25T22:59:59.999Z',
      ]);
    });

    it('may be open at either end', async () => {
      const instants = ['2026-05-10T10:00:00.000Z', '2026-05-12T10:00:00.000Z'];
      expect(await ordersCreated(instants, 'createdFrom=2026-05-11')).toEqual([
        '2026-05-12T10:00:00.000Z',
      ]);
      expect(await ordersCreated(instants, 'createdTo=2026-05-11')).toEqual([
        '2026-05-10T10:00:00.000Z',
      ]);
    });

    it('refuses a date that does not exist', async () => {
      await get(
        harness,
        agent,
        '/api/work-orders?createdFrom=2026-02-30',
      ).expect(400);
    });
  });

  it('refuses a caller who is not signed in', async () => {
    await supertest(harness.app.server)
      .get(`/api/work-orders?status=${ACTIVE_WORK_ORDERS}`)
      .expect(401);
  });
});
