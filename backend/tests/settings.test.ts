import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CSRF_TOKEN_HEADER,
  publicWorkshopInfoSchema,
  settingsResponseSchema,
} from 'shared';
import { createTestApp, type TestApp } from './helpers/app.js';
import { jsonBody } from './helpers/http.js';
import { anonymousAgent, loginAs, type Agent } from './helpers/auth.js';
import { SETTING_KEYS } from '../src/config/settings.js';

/**
 * B3.5/B9.7.1 — workshop settings (PROJECT_SPEC.md §4.2).
 *
 * `GET /api/public/workshop` exposes only the deliberately public fields;
 * `GET /api/settings` returns the full view behind a login.
 * `PATCH /api/settings` is `ADMIN`-only and writes one group at a time.
 */

describe('settings reads', () => {
  let harness: TestApp;
  let agent: Agent;

  beforeAll(async () => {
    harness = await createTestApp();
    agent = await loginAs(harness);
  });

  afterAll(async () => {
    await harness.close();
  });

  it('serves the built-in defaults when nothing is stored', async () => {
    const response = await supertest(harness.app.server)
      .get('/api/public/workshop')
      .expect(200);

    const info = publicWorkshopInfoSchema.parse(jsonBody(response));
    expect(info.openingHours).toHaveLength(7);
    expect(info.workshop.name).toBe('M&R AUTOMOTIVE');
    expect(info.workshop.secondaryPhone).toBe('+46 737 01 84 04');
  });

  it('does not expose operational settings on the public route', async () => {
    const response = await supertest(harness.app.server)
      .get('/api/public/workshop')
      .expect(200);
    expect(response.text).not.toContain('defaultHourlyRateOre');
  });

  it('reads a stored workshop group back through the typed accessor', async () => {
    await harness.app.prisma.setting.create({
      data: {
        key: SETTING_KEYS.workshop,
        valueJson: {
          name: 'Test M&R Automotive AB',
          orgNumber: '556999-0001',
          address: 'Testgatan 1',
          postalCode: '111 11',
          city: 'Teststad',
          phone: '08-000 11 22',
          email: 'test@mrautomotive.se',
        },
      },
    });

    const response = await supertest(harness.app.server)
      .get('/api/public/workshop')
      .expect(200);
    const workshop = publicWorkshopInfoSchema.parse(
      jsonBody(response),
    ).workshop;
    expect(workshop.name).toBe('Test M&R Automotive AB');
    expect(workshop.secondaryPhone).toBeNull();
  });

  it('reads stored opening hours and operational settings back', async () => {
    await harness.app.prisma.setting.createMany({
      data: [
        {
          key: SETTING_KEYS.openingHours,
          valueJson: [
            { weekday: 'MONDAY', opensAt: '06:30', closesAt: '15:30' },
            { weekday: 'TUESDAY', opensAt: '06:30', closesAt: '15:30' },
            { weekday: 'WEDNESDAY', opensAt: '06:30', closesAt: '15:30' },
            { weekday: 'THURSDAY', opensAt: '06:30', closesAt: '15:30' },
            { weekday: 'FRIDAY', opensAt: '06:30', closesAt: '15:30' },
            { weekday: 'SATURDAY', opensAt: null, closesAt: null },
            { weekday: 'SUNDAY', opensAt: null, closesAt: null },
          ],
        },
        {
          key: SETTING_KEYS.operational,
          valueJson: {
            defaultHourlyRateOre: 72_500,
            quoteValidityDays: 21,
          },
        },
      ],
    });

    const response = await supertest(harness.app.server)
      .get('/api/settings')
      .set('cookie', agent.cookies.join('; '))
      .expect(200);

    const settings = settingsResponseSchema.parse(jsonBody(response));
    expect(settings.openingHours[0]?.opensAt).toBe('06:30');
    expect(settings.operational.defaultHourlyRateOre).toBe(72_500);
    expect(settings.operational.quoteValidityDays).toBe(21);
  });

  it('requires a login for the full settings view', async () => {
    await supertest(harness.app.server).get('/api/settings').expect(401);

    const response = await supertest(harness.app.server)
      .get('/api/settings')
      .set('cookie', agent.cookies.join('; '))
      .expect(200);

    const settings = settingsResponseSchema.parse(jsonBody(response));
    expect(settings.operational.quoteValidityDays).toBeGreaterThan(0);
  });

  it('surfaces a corrupted setting rather than hiding it', async () => {
    await harness.app.prisma.setting.upsert({
      where: { key: SETTING_KEYS.operational },
      update: { valueJson: { nonsense: true } },
      create: { key: SETTING_KEYS.operational, valueJson: { nonsense: true } },
    });

    await supertest(harness.app.server)
      .get('/api/settings')
      .set('cookie', agent.cookies.join('; '))
      .expect(500);
  });
});

describe('B9.7.1 — writing settings', () => {
  let harness: TestApp;
  let admin: Agent;

  beforeAll(async () => {
    harness = await createTestApp();
    admin = await loginAs(harness, { role: 'ADMIN' });
  });

  afterAll(async () => {
    await harness.close();
  });

  it('writes one group and leaves the others untouched', async () => {
    const before = settingsResponseSchema.parse(
      jsonBody(
        await supertest(harness.app.server)
          .get('/api/settings')
          .set('cookie', admin.cookies.join('; '))
          .expect(200),
      ),
    );

    const response = await supertest(harness.app.server)
      .patch('/api/settings')
      .set('cookie', admin.cookies.join('; '))
      .set(CSRF_TOKEN_HEADER, admin.csrfToken)
      .send({
        operational: {
          defaultHourlyRateOre: 71_000,
          quoteValidityDays: 45,
        },
      })
      .expect(200);

    const after = settingsResponseSchema.parse(jsonBody(response));
    expect(after.operational.defaultHourlyRateOre).toBe(71_000);
    expect(after.operational.quoteValidityDays).toBe(45);
    // The workshop group was not part of this request.
    expect(after.workshop).toEqual(before.workshop);
  });

  it('rejects an invalid value rather than writing it', async () => {
    await supertest(harness.app.server)
      .patch('/api/settings')
      .set('cookie', admin.cookies.join('; '))
      .set(CSRF_TOKEN_HEADER, admin.csrfToken)
      .send({
        workshop: {
          name: '',
          orgNumber: '556123-4567',
          address: 'Verkstadsgatan 1',
          postalCode: '111 22',
          city: 'Stockholm',
          phone: '08-000 00 00',
          email: 'info@mrautomotive.se',
        },
      })
      .expect(400);
  });

  it('refuses a mechanic', async () => {
    const mechanic = await loginAs(harness, { role: 'MECHANIC' });
    await supertest(harness.app.server)
      .patch('/api/settings')
      .set('cookie', mechanic.cookies.join('; '))
      .set(CSRF_TOKEN_HEADER, mechanic.csrfToken)
      .send({
        operational: {
          defaultHourlyRateOre: 1,
          quoteValidityDays: 1,
        },
      })
      .expect(403);
  });

  it('refuses an unauthenticated caller', async () => {
    // `anonymousAgent` completes the CSRF handshake with no session, so the
    // request is refused by the *auth* guard rather than by CSRF rejecting a
    // request that carries no token at all (§5.2's separate, earlier check).
    const anonymous = await anonymousAgent(harness);
    await supertest(harness.app.server)
      .patch('/api/settings')
      .set('cookie', anonymous.cookies.join('; '))
      .set(CSRF_TOKEN_HEADER, anonymous.csrfToken)
      .send({
        operational: {
          defaultHourlyRateOre: 1,
          quoteValidityDays: 1,
        },
      })
      .expect(401);
  });
});

/**
 * §7.1 was withdrawn 2026-12-30. Until then the operational group also held two
 * daily lookup ceilings, and every installation that saved it has them stored.
 */
describe('operational settings saved with the withdrawn lookup ceilings', () => {
  let harness: TestApp;
  let admin: Agent;

  const stored = {
    defaultHourlyRateOre: 68_000,
    quoteValidityDays: 14,
    vehicleLookupDailyLimitStaff: 200,
    vehicleLookupDailyLimitPublic: 100,
  };

  beforeAll(async () => {
    harness = await createTestApp();
    admin = await loginAs(harness, { role: 'ADMIN' });
    await harness.app.prisma.setting.create({
      data: { key: SETTING_KEYS.operational, valueJson: stored },
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  async function readSettings() {
    return jsonBody(
      await supertest(harness.app.server)
        .get('/api/settings')
        .set('cookie', admin.cookies.join('; '))
        .expect(200),
    );
  }

  function save(body: Record<string, unknown>) {
    return supertest(harness.app.server)
      .patch('/api/settings')
      .set('cookie', admin.cookies.join('; '))
      .set(CSRF_TOKEN_HEADER, admin.csrfToken)
      .send(body);
  }

  it('reads them without the old fields', async () => {
    expect(await readSettings()).toMatchObject({
      operational: { defaultHourlyRateOre: 68_000, quoteValidityDays: 14 },
    });
    expect(JSON.stringify(await readSettings())).not.toContain('vehicleLookup');
  });

  it('saves another group and leaves the stored row alone', async () => {
    await save({ specialDays: [] }).expect(200);

    const row = await harness.app.prisma.setting.findUniqueOrThrow({
      where: { key: SETTING_KEYS.operational },
    });
    expect(row.valueJson).toEqual(stored);
  });

  it('drops the old fields on the next save, also from a page opened before the update', async () => {
    const { updatedAt } = settingsResponseSchema.parse(await readSettings());

    await save({
      operational: { ...stored, quoteValidityDays: 20 },
      expectedUpdatedAt: { operational: updatedAt.operational },
    }).expect(200);

    const row = await harness.app.prisma.setting.findUniqueOrThrow({
      where: { key: SETTING_KEYS.operational },
    });
    expect(row.valueJson).toEqual({
      defaultHourlyRateOre: 68_000,
      quoteValidityDays: 20,
    });
  });
});
