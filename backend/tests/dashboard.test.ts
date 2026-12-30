import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import supertest from 'supertest';
import {
  DASHBOARD_ACTION_LIMIT,
  bookingRequestListResponseSchema,
  dashboardSchema,
  workOrderListResponseSchema,
  workOrderResponseSchema,
  type Dashboard,
  type WorkOrderStatus,
} from 'shared';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginAs, type Agent } from './helpers/auth.js';
import { jsonBody } from './helpers/http.js';
import {
  get,
  labourLine,
  post,
  seedArticle,
  seedSubject,
  type SeededSubject,
} from './helpers/work-orders.js';

/**
 * B6.8.2 — the typed reads F5 needs (PROJECT_SPEC.md §6.8).
 *
 * "What is happening today", answered in one request so every card agrees
 * about what today is — and about *where* today is, because the workshop is
 * in Europe/Stockholm and the container is in UTC (§3.6).
 */

describe('the dashboard', () => {
  let harness: TestApp;
  let agent: Agent;
  let subject: SeededSubject;

  beforeAll(async () => {
    harness = await createTestApp();
    agent = await loginAs(harness, { role: 'ADMIN' });
    subject = await seedSubject(harness);
  });

  afterAll(async () => {
    await harness.close();
  });

  function read(query = ''): Promise<unknown> {
    return get(harness, agent, `/api/dashboard${query}`).then((response) =>
      jsonBody(response),
    );
  }

  async function orderInStatus(status: 'AWAITING_PARTS'): Promise<void> {
    const created = workOrderResponseSchema.parse(
      jsonBody(
        await post(harness, agent, '/api/work-orders', {
          vehicleId: subject.vehicleId,
          customerId: subject.customerId,
          description: 'Väntar på delar',
        }).expect(201),
      ),
    ).workOrder;

    const started = workOrderResponseSchema.parse(
      jsonBody(
        await post(harness, agent, `/api/work-orders/${created.id}/status`, {
          status: 'IN_PROGRESS',
          version: created.version,
        }).expect(200),
      ),
    ).workOrder;

    await post(harness, agent, `/api/work-orders/${created.id}/status`, {
      status,
      version: started.version,
    }).expect(200);
  }

  it('answers with a Europe/Stockholm day and the UTC window it covers', async () => {
    // 29 March 2026 is 23 hours long in Sweden; 25 October is 25. A window
    // built by adding 24 hours loses an hour of bookings twice a year.
    const spring = dashboardSchema.parse(await read('?date=2026-03-29'));
    expect(spring.from).toBe('2026-03-28T23:00:00.000Z');
    expect(spring.to).toBe('2026-03-29T22:00:00.000Z');

    const autumn = dashboardSchema.parse(await read('?date=2026-10-25'));
    expect(autumn.from).toBe('2026-10-24T22:00:00.000Z');
    expect(autumn.to).toBe('2026-10-25T23:00:00.000Z');
  });

  it('defaults to today in Stockholm rather than today in UTC', async () => {
    const body = dashboardSchema.parse(await read());
    const stockholmToday = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Stockholm',
    }).format(new Date());

    expect(body.date).toBe(stockholmToday);
  });

  it("lists the day's bookings, including one that started yesterday", async () => {
    await harness.app.prisma.booking.createMany({
      data: [
        {
          customerId: subject.customerId,
          vehicleId: subject.vehicleId,
          startsAt: new Date('2026-04-14T07:00:00.000Z'),
          endsAt: new Date('2026-04-14T09:00:00.000Z'),
        },
        // Began the day before and runs into this one: it belongs on today's
        // calendar, and a view that hid it would lie about the workshop's day.
        {
          customerId: subject.customerId,
          vehicleId: subject.vehicleId,
          startsAt: new Date('2026-04-13T15:00:00.000Z'),
          endsAt: new Date('2026-04-14T08:00:00.000Z'),
        },
        {
          customerId: subject.customerId,
          vehicleId: subject.vehicleId,
          startsAt: new Date('2026-04-20T07:00:00.000Z'),
          endsAt: new Date('2026-04-20T09:00:00.000Z'),
        },
      ],
    });

    const body = dashboardSchema.parse(await read('?date=2026-04-14'));
    expect(body.todaysBookings).toHaveLength(2);
    expect(
      body.todaysBookings.every((booking) => booking.customer.name !== ''),
    ).toBe(true);
  });

  it('counts unhandled booking requests, matching the navigation badge', async () => {
    await harness.app.prisma.bookingRequest.createMany({
      data: [
        { customerName: 'A', phone: '0700000001', serviceTypeIds: [] },
        { customerName: 'B', phone: '0700000002', serviceTypeIds: [] },
        {
          customerName: 'C',
          phone: '0700000003',
          serviceTypeIds: [],
          status: 'REJECTED',
        },
      ],
    });

    expect(dashboardSchema.parse(await read()).unhandledBookingRequests).toBe(
      2,
    );
  });

  it('counts work that is stuck and work that is waiting for a customer', async () => {
    await orderInStatus('AWAITING_PARTS');

    const body = dashboardSchema.parse(await read());
    expect(body.awaitingParts).toBe(1);
    expect(body.readyForPickup).toBe(0);
  });

  it('lists inspections due soon, including overdue ones', async () => {
    const today = new Date();
    const inDays = (days: number): Date => {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() + days);
      return new Date(date.toISOString().slice(0, 10));
    };

    await harness.app.prisma.vehicle.update({
      where: { id: subject.vehicleId },
      data: { nextInspectionDueDate: inDays(-5) },
    });
    const soon = await harness.app.prisma.vehicle.create({
      data: {
        registrationNumber: 'ZZZ99Z',
        registrationNumberDisplay: 'ZZZ 99Z',
        make: 'Saab',
        model: '9-3',
        nextInspectionDueDate: inDays(30),
      },
      select: { id: true },
    });
    await harness.app.prisma.vehicle.create({
      data: {
        registrationNumber: 'YYY88Y',
        registrationNumberDisplay: 'YYY 88Y',
        make: 'Saab',
        model: '9-5',
        nextInspectionDueDate: inDays(120),
      },
    });
    // Long overdue: sold, scrapped, or someone else's problem. Because the
    // list is ordered by due date, an unbounded lower end would put rows like
    // this one at the top and push every car worth calling about off it.
    await harness.app.prisma.vehicle.create({
      data: {
        registrationNumber: 'XXX77X',
        registrationNumberDisplay: 'XXX 77X',
        make: 'Saab',
        model: '900',
        nextInspectionDueDate: inDays(-500),
      },
    });

    const body = dashboardSchema.parse(await read());
    const ids = body.inspectionsDueSoon.map((vehicle) => vehicle.id);

    // Recently overdue first: a car whose inspection expired last week is the
    // one the workshop most wants to ring about, not the one to drop.
    expect(ids).toEqual([subject.vehicleId, soon.id]);
    expect(body.inspectionsDueSoonCount).toBe(2);
    expect(body.inspectionsDueSoon[0]?.customer?.name).toBe('Anna Svensson');
    expect(body.inspectionsDueSoon[1]?.customer).toBeNull();
  });

  it('counts articles below their minimum', async () => {
    await seedArticle(harness, agent.userId, {
      openingStock: '1',
      minimumQuantity: '5',
    });
    await seedArticle(harness, agent.userId, {
      openingStock: '50',
      minimumQuantity: '5',
    });

    expect(dashboardSchema.parse(await read()).lowStockArticles).toBe(1);
  });

  it('rejects a date that is not a real day', async () => {
    await get(harness, agent, '/api/dashboard?date=2026-02-30').expect(400);
  });

  it('requires a session', async () => {
    await supertest(harness.app.server).get('/api/dashboard').expect(401);
  });

  it('is unaffected by work orders that are only drafts', async () => {
    await post(harness, agent, '/api/work-orders', {
      vehicleId: subject.vehicleId,
      customerId: subject.customerId,
      description: 'Utkast',
    }).expect(201);
    await post(
      harness,
      agent,
      `/api/work-orders/${String(
        workOrderResponseSchema.parse(
          jsonBody(
            await post(harness, agent, '/api/work-orders', {
              vehicleId: subject.vehicleId,
              customerId: subject.customerId,
              description: 'Utkast 2',
            }).expect(201),
          ),
        ).workOrder.id,
      )}/lines`,
      labourLine(),
    ).expect(201);

    const body = dashboardSchema.parse(await read());
    expect(body.awaitingParts).toBe(1);
    expect(body.readyForPickup).toBe(0);
  });
});

describe('the actionable queues (F13.1.4)', () => {
  let harness: TestApp;
  let mechanic: Agent;
  let colleague: Agent;
  let subject: SeededSubject;

  beforeAll(async () => {
    harness = await createTestApp();
    mechanic = await loginAs(harness, { role: 'MECHANIC' });
    colleague = await loginAs(harness, { role: 'MECHANIC' });
    subject = await seedSubject(harness);
  });

  afterAll(async () => {
    await harness.close();
  });

  async function read(query = ''): Promise<Dashboard> {
    return dashboardSchema.parse(
      jsonBody(
        await get(harness, mechanic, `/api/dashboard${query}`).expect(200),
      ),
    );
  }

  async function listOrders(query: string) {
    return workOrderListResponseSchema.parse(
      jsonBody(
        await get(
          harness,
          mechanic,
          `/api/work-orders?limit=100&${query}`,
        ).expect(200),
      ),
    ).data;
  }

  async function order(
    status: WorkOrderStatus,
    assignedUserId: string | null,
  ): Promise<string> {
    const created = await harness.app.prisma.workOrder.create({
      data: {
        vehicleId: subject.vehicleId,
        customerId: subject.customerId,
        description: `${status} arbete`,
        status,
        assignedUserId,
      },
      select: { id: true },
    });
    return created.id;
  }

  it('lists the longest-waiting pending requests first, and counts all', async () => {
    for (let index = 0; index < DASHBOARD_ACTION_LIMIT + 2; index += 1) {
      await harness.app.prisma.bookingRequest.create({
        data: {
          customerName: `Kund ${String(index)}`,
          phone: '0700000001',
          email: 'hemlig@example.se',
          message: 'Hemligt meddelande',
          sourceIpHash: 'hemlig-hash',
          serviceTypeIds: [],
          // Inserted newest first, so insertion order cannot pass for age.
          submittedAt: new Date(Date.UTC(2026, 5, 20 - index)),
        },
      });
    }
    await harness.app.prisma.bookingRequest.create({
      data: {
        customerName: 'Skräp',
        phone: '0700000002',
        serviceTypeIds: [],
        status: 'SPAM',
        submittedAt: new Date(Date.UTC(2020, 0, 1)),
      },
    });

    const body = await read();
    expect(body.pendingRequests.map((request) => request.customerName)).toEqual(
      ['Kund 6', 'Kund 5', 'Kund 4', 'Kund 3', 'Kund 2'],
    );
    expect(body.unhandledBookingRequests).toBe(DASHBOARD_ACTION_LIMIT + 2);

    const inbox = bookingRequestListResponseSchema.parse(
      jsonBody(
        await get(
          harness,
          mechanic,
          '/api/booking-requests?status=PENDING&limit=100',
        ).expect(200),
      ),
    );
    expect(inbox.data).toHaveLength(body.unhandledBookingRequests);

    // The start page needs who and when, not the contents of the request.
    expect(JSON.stringify(body)).not.toMatch(/hemlig/i);
  });

  it("lists the selected day's bookings that still need a mechanic", async () => {
    const slot = {
      customerId: subject.customerId,
      startsAt: new Date('2026-06-10T07:00:00.000Z'),
      endsAt: new Date('2026-06-10T08:00:00.000Z'),
    };
    const waiting = await harness.app.prisma.booking.create({
      data: slot,
      select: { id: true },
    });
    await harness.app.prisma.booking.createMany({
      data: [
        { ...slot, assignedUserId: mechanic.userId },
        { ...slot, status: 'CANCELLED' },
        { ...slot, status: 'NO_SHOW' },
        { ...slot, status: 'DONE' },
      ],
    });

    const body = await read('?date=2026-06-10');
    expect(body.todaysBookings).toHaveLength(5);
    expect(body.unassignedBookings.map((booking) => booking.id)).toEqual([
      waiting.id,
    ]);
    expect((await read('?date=2026-06-11')).unassignedBookings).toEqual([]);
  });

  it('counts and lists active work with the same filter as the order list', async () => {
    for (let index = 0; index < DASHBOARD_ACTION_LIMIT; index += 1) {
      await order('IN_PROGRESS', mechanic.userId);
    }
    await order('DRAFT', mechanic.userId);
    await order('AWAITING_PARTS', colleague.userId);
    await order('READY_FOR_PICKUP', null);
    await order('IN_PROGRESS', null);
    await order('COMPLETED', mechanic.userId);
    await order('CANCELLED', null);
    const active = (row: { status: WorkOrderStatus }): boolean =>
      row.status !== 'COMPLETED' && row.status !== 'CANCELLED';

    const mine = await read(`?assignedUserId=${mechanic.userId}`);
    const mineInList = (
      await listOrders(`assignedUserId=${mechanic.userId}`)
    ).filter(active);
    expect(mine.activeWorkOrderCount).toBe(6);
    expect(mineInList).toHaveLength(6);
    expect(mine.activeWorkOrders.map((row) => row.id)).toEqual(
      mineInList.slice(0, DASHBOARD_ACTION_LIMIT).map((row) => row.id),
    );

    const workshop = await read();
    expect(workshop.activeWorkOrderCount).toBe(9);
    expect(workshop.activeWorkOrders).toHaveLength(DASHBOARD_ACTION_LIMIT);

    // The workshop-wide numbers do not follow the chosen mechanic, so
    // unassigned work is announced in every view.
    for (const body of [mine, workshop]) {
      expect(body.inProgress).toBe(6);
      expect(body.awaitingParts).toBe(1);
      expect(body.unassignedWorkOrderCount).toBe(2);
    }
    expect(await listOrders('status=IN_PROGRESS')).toHaveLength(6);
    expect(
      (await listOrders('assignedUserId=unassigned')).filter(active),
    ).toHaveLength(2);
  });

  it('answers an unknown mechanic with no work of their own', async () => {
    const body = await read('?assignedUserId=missing');
    expect(body.activeWorkOrders).toEqual([]);
    expect(body.activeWorkOrderCount).toBe(0);
  });
});
