import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SEARCH_RESULTS_PER_CATEGORY,
  customerSchema,
  searchResponseSchema,
  type SearchResult,
} from 'shared';
import { createTestApp, type TestApp } from './helpers/app.js';
import { jsonBody } from './helpers/http.js';
import { loginAs, withAgent, type Agent } from './helpers/auth.js';
import { seedSubject, type SeededSubject } from './helpers/work-orders.js';

/**
 * B3.4 / B4.6 — the one search box in the top bar (PROJECT_SPEC.md §6.3).
 *
 * Customers, vehicles and articles, and since F13.1.3 work orders and quotes by
 * number. Each category is capped so one crowded kind cannot fill the list.
 */

async function createArticle(
  harness: TestApp,
  agent: Agent,
  body: Record<string, unknown>,
): Promise<void> {
  await withAgent(supertest(harness.app.server).post('/api/articles'), agent)
    .send(body)
    .expect(201);
}

async function createCustomer(
  harness: TestApp,
  agent: Agent,
  body: Record<string, unknown>,
): Promise<string> {
  const response = await withAgent(
    supertest(harness.app.server).post('/api/customers'),
    agent,
  )
    .send(body)
    .expect(201);
  return customerSchema.parse(jsonBody(response)).id;
}

async function createVehicle(
  harness: TestApp,
  agent: Agent,
  body: Record<string, unknown>,
): Promise<void> {
  await withAgent(supertest(harness.app.server).post('/api/vehicles'), agent)
    .send(body)
    .expect(201);
}

describe('global search', () => {
  let harness: TestApp;
  let agent: Agent;

  beforeAll(async () => {
    harness = await createTestApp();
    agent = await loginAs(harness);
    const admin = await loginAs(harness, { role: 'ADMIN' });

    const owner = await createCustomer(harness, agent, {
      type: 'PRIVATE',
      name: 'Bengt Bäckström',
      phone: '070-555 12 34',
    });
    await createVehicle(harness, agent, {
      registrationNumber: 'BEN12T',
      customerId: owner,
      make: 'Volvo',
      model: 'XC60',
    });
    await createVehicle(harness, agent, {
      registrationNumber: 'ORP999',
      make: 'Volvo',
      model: 'XC90',
    });
    await createArticle(harness, admin, {
      sku: 'SEARCH-OLJA-1',
      name: 'Motorolja Volvo Long Life',
      unit: 'LITRE',
      salesPriceOre: 12_900,
      oeNumbers: ['31414412'],
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  async function search(query: string): Promise<SearchResult[]> {
    const response = await supertest(harness.app.server)
      .get(`/api/search?q=${encodeURIComponent(query)}`)
      .set('cookie', agent.cookies.join('; '))
      .expect(200);
    return searchResponseSchema.parse(jsonBody(response)).results;
  }

  it('rejects an unauthenticated caller', async () => {
    await supertest(harness.app.server).get('/api/search?q=volvo').expect(401);
  });

  it('finds a customer by name', async () => {
    const results = await search('bäckström');
    expect(
      results.some(
        (hit) => hit.type === 'CUSTOMER' && hit.name === 'Bengt Bäckström',
      ),
    ).toBe(true);
  });

  it('finds a vehicle by registration number, however spelled', async () => {
    const results = await search('ben 12 t');
    const vehicle = results.find((hit) => hit.type === 'VEHICLE');
    expect(vehicle?.type).toBe('VEHICLE');
    if (vehicle?.type === 'VEHICLE') {
      expect(vehicle.registrationNumber).toBe('BEN12T');
      expect(vehicle.customerName).toBe('Bengt Bäckström');
    }
  });

  it('reports a vehicle with no owner as customerName null', async () => {
    const results = await search('ORP999');
    const vehicle = results.find((hit) => hit.type === 'VEHICLE');
    expect(vehicle?.type === 'VEHICLE' && vehicle.customerName).toBeNull();
  });

  it('caps each category', async () => {
    for (let i = 0; i < SEARCH_RESULTS_PER_CATEGORY + 5; i += 1) {
      await createCustomer(harness, agent, {
        type: 'PRIVATE',
        name: `Sökbar Person ${String(i)}`,
        phone: '070-000 00 00',
      });
    }
    const results = await search('Sökbar Person');
    expect(results.filter((hit) => hit.type === 'CUSTOMER')).toHaveLength(
      SEARCH_RESULTS_PER_CATEGORY,
    );
  });

  it('returns nothing for a query that is only wildcards', async () => {
    expect(await search('%%%')).toEqual([]);
  });

  it('finds an article by name (B4.6.1)', async () => {
    const results = await search('long life');
    const article = results.find((hit) => hit.type === 'ARTICLE');
    expect(article?.type).toBe('ARTICLE');
    if (article?.type === 'ARTICLE') {
      expect(article.sku).toBe('SEARCH-OLJA-1');
      expect(article.unit).toBe('LITRE');
    }
  });

  it('finds an article by OE number', async () => {
    const results = await search('31414412');
    expect(
      results.some(
        (hit) => hit.type === 'ARTICLE' && hit.sku === 'SEARCH-OLJA-1',
      ),
    ).toBe(true);
  });
});

describe('search on a document number (F13.1.3)', () => {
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

  async function order(number: string | null): Promise<string> {
    const created = await harness.app.prisma.workOrder.create({
      data: {
        number,
        vehicleId: subject.vehicleId,
        customerId: subject.customerId,
        status: number === null ? 'DRAFT' : 'IN_PROGRESS',
        // The words a free-text search would match, and this one must not.
        description: 'AO-2031-0001 OF-2031-0001',
      },
      select: { id: true },
    });
    return created.id;
  }

  async function quote(
    workOrderId: string,
    number: string | null,
    revision = 1,
  ): Promise<string> {
    const created = await harness.app.prisma.quote.create({
      data: {
        workOrderId,
        number,
        revision,
        status: number === null ? 'DRAFT' : 'SENT',
        validUntil: new Date('2031-12-31'),
        netOre: 0,
        vatOre: 0,
        grossOre: 0,
        roundingOre: 0,
      },
      select: { id: true },
    });
    return created.id;
  }

  async function search(query: string): Promise<SearchResult[]> {
    const response = await supertest(harness.app.server)
      .get(`/api/search?q=${encodeURIComponent(query)}`)
      .set('cookie', agent.cookies.join('; '))
      .expect(200);
    return searchResponseSchema.parse(jsonBody(response)).results;
  }

  it('requires a login', async () => {
    await supertest(harness.app.server)
      .get('/api/search?q=AO-2031-0001')
      .expect(401);
  });

  it('finds a work order by its exact number, however it is typed', async () => {
    const id = await order('AO-2030-0042');

    for (const typed of [
      'AO-2030-0042',
      'ao-2030-0042',
      ' AO 2030 0042 ',
      'ao20300042',
    ]) {
      expect(await search(typed)).toEqual([
        {
          type: 'WORK_ORDER',
          id,
          number: 'AO-2030-0042',
          status: 'IN_PROGRESS',
          registrationNumberDisplay: expect.any(String) as unknown,
          make: 'Volvo',
          model: 'V70',
          customerName: 'Anna Svensson',
        },
      ]);
    }
  });

  it('finds a quote together with the order its page belongs to', async () => {
    const workOrderId = await order('AO-2029-0001');
    const id = await quote(workOrderId, 'OF-2029-0007', 2);

    expect(await search('of-2029-0007')).toEqual([
      {
        type: 'QUOTE',
        id,
        workOrderId,
        number: 'OF-2029-0007',
        revision: 2,
        status: 'SENT',
        registrationNumberDisplay: expect.any(String) as unknown,
        customerName: 'Anna Svensson',
      },
    ]);
  });

  it('finds by prefix, highest number first, up to the cap', async () => {
    const total = SEARCH_RESULTS_PER_CATEGORY + 3;
    for (let index = 1; index <= total; index += 1) {
      await order(`AO-2028-${String(index).padStart(4, '0')}`);
    }

    const numbers = (await search('AO-2028')).map((hit) =>
      hit.type === 'WORK_ORDER' ? hit.number : hit.type,
    );
    expect(numbers).toEqual(
      Array.from(
        { length: SEARCH_RESULTS_PER_CATEGORY },
        (_, index) => `AO-2028-${String(total - index).padStart(4, '0')}`,
      ),
    );
    expect(await search('AO-2028-001')).toHaveLength(4);
  });

  it('never lists a draft, which has no number', async () => {
    const draftId = await order(null);
    await quote(draftId, null);

    const results = [...(await search('AO-2')), ...(await search('OF-2'))];
    expect(results.some((hit) => hit.id === draftId)).toBe(false);
    expect(
      results.every(
        (hit) => hit.type !== 'QUOTE' || hit.workOrderId !== draftId,
      ),
    ).toBe(true);
  });

  it('does not search the text of orders', async () => {
    expect(await search('AO-2031-0001')).toEqual([]);
    expect(await search('OF-2031-0001')).toEqual([]);
  });

  it('needs a digit, so a name being typed does not list every quote', async () => {
    await quote(await order('AO-2027-0001'), 'OF-2027-0001');

    expect(await search('of')).toEqual([]);
    expect(await search('AO-')).toEqual([]);
    expect(await search('2027-0001')).toEqual([]);
  });

  it('answers a number that is too long with nothing', async () => {
    expect(await search('AO-2030-00421')).toEqual([]);
  });
});
