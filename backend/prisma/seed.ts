import {
  checklistTemplateItemSchema,
  createUserInputSchema,
  formatRegNrForDisplay,
  isNonStandardPlate,
  normalisePhone,
  normaliseRegNr,
  DEFAULT_OPENING_HOURS,
  workshopDetailsSchema,
} from 'shared';
import { pino } from 'pino';
import { z } from 'zod';
import { loadDotEnv } from '../src/config/dotenv.js';
import { loadEnv } from '../src/config/env.js';
import {
  DEFAULT_OPERATIONAL_SETTINGS,
  SETTING_KEYS,
} from '../src/config/settings.js';
import { hashPassword } from '../src/lib/password.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { recomputeRecommendationsForVehicle } from '../src/modules/service-recommendations/service.js';

/**
 * Development seed data. Wired through `prisma.config.ts#migrations.seed`
 * (Prisma 7 replaced `package.json#prisma.seed`) and always run explicitly —
 * `prisma migrate dev` no longer implies it (B0.4.8).
 *
 * Each iteration adds its own rows: B2 the two staff users, B3 the workshop
 * settings plus a handful of customers and vehicles, B4 articles. Everything
 * upserts on a stable key, so a second run is a no-op rather than an error.
 */

loadDotEnv();
const env = loadEnv();

const logger = pino({ level: env.LOG_LEVEL });

if (env.NODE_ENV === 'production') {
  logger.fatal('Refusing to seed a production database.');
  process.exit(1);
}

/**
 * The two development administrators, read from the git-ignored `.env` so
 * that real names and passwords never enter the repository. `.env.example`
 * lists the variables with placeholder values. They are recreated with
 * `pnpm --filter backend prisma:seed`; the guard above makes this script
 * refuse to run against production, where the first administrator is made
 * with `user:create-admin` instead.
 *
 * Parsed through `createUserInputSchema`, the schema the admin panel's form
 * uses, so a seeded account obeys the same rules as one made by hand — the
 * minimum password length of 6 included (docs/DECISIONS.md).
 *
 * `config/env.ts` reads them, as optional, because the server must start
 * without them; this schema is where they become required.
 */
const seedEnvSchema = z.object({
  SEED_ADMIN_1_EMAIL: z.string(),
  SEED_ADMIN_1_NAME: z.string(),
  SEED_ADMIN_1_PASSWORD: z.string(),
  SEED_ADMIN_2_EMAIL: z.string(),
  SEED_ADMIN_2_NAME: z.string(),
  SEED_ADMIN_2_PASSWORD: z.string(),
});

const seedEnv = seedEnvSchema.safeParse(env);
if (!seedEnv.success) {
  logger.fatal(
    { missing: seedEnv.error.issues.map((issue) => issue.path.join('.')) },
    'Set the SEED_ADMIN_* variables in .env before seeding (see .env.example).',
  );
  process.exit(1);
}

/** Recorded as the author of the seeded stock movements and service rules. */
const SEED_FIRST_ADMIN = createUserInputSchema.parse({
  email: seedEnv.data.SEED_ADMIN_1_EMAIL.trim().toLowerCase(),
  name: seedEnv.data.SEED_ADMIN_1_NAME,
  role: 'ADMIN',
  password: seedEnv.data.SEED_ADMIN_1_PASSWORD,
});

const SEED_USERS = [
  SEED_FIRST_ADMIN,
  createUserInputSchema.parse({
    email: seedEnv.data.SEED_ADMIN_2_EMAIL.trim().toLowerCase(),
    name: seedEnv.data.SEED_ADMIN_2_NAME,
    role: 'ADMIN',
    password: seedEnv.data.SEED_ADMIN_2_PASSWORD,
  }),
];

/**
 * Dev-realistic workshop details; production sets its own in B12. Parsed
 * through the same schema the admin write in B9.7 will use, so a bad seed
 * fails here rather than at the first `GET /api/public/workshop`.
 */
const SEED_WORKSHOP = workshopDetailsSchema.parse({
  name: 'M&R AUTOMOTIVE',
  orgNumber: '556123-4567',
  address: 'Gustavslundsvägen 10',
  postalCode: '241 39',
  city: 'Eslöv',
  phone: '+46 765 79 54 90',
  secondaryPhone: '+46 737 01 84 04',
  email: 'info@mrautomotive.se',
});

/** Stable ids so a re-run updates rather than duplicates (B3). */
const SEED_CUSTOMERS = [
  {
    id: '01900000-0000-7000-8000-0000000c0001',
    type: 'PRIVATE',
    name: 'Cecilia Karlsson',
    phone: '070-123 45 67',
    email: 'cecilia.karlsson@example.se',
    address: 'Björkstigen 4, 171 52 Solna',
    orgNumber: null,
  },
  {
    id: '01900000-0000-7000-8000-0000000c0002',
    type: 'PRIVATE',
    name: 'David Lindqvist',
    phone: '0733-99 88 77',
    email: null,
    address: null,
    orgNumber: null,
  },
  {
    id: '01900000-0000-7000-8000-0000000c0003',
    type: 'COMPANY',
    name: 'Solna Bud & Frakt AB',
    phone: '08-55 66 77 88',
    email: 'fordon@solnabud.se',
    address: 'Fraktgatan 9, 169 70 Solna',
    orgNumber: '559111-2222',
  },
] as const;

const SEED_VEHICLES = [
  {
    regNr: 'ABC12A',
    customerId: SEED_CUSTOMERS[0].id,
    make: 'Volvo',
    model: 'V70',
    modelYear: 2016,
    fuelType: 'Diesel',
    firstRegistrationDate: '2016-03-14',
    lastInspectionDate: '2025-02-10',
    nextInspectionDueDate: '2026-02-28',
  },
  {
    regNr: 'XYZ789',
    customerId: SEED_CUSTOMERS[0].id,
    make: 'Toyota',
    model: 'Corolla',
    modelYear: 2020,
    fuelType: 'Hybrid',
    firstRegistrationDate: '2020-06-01',
    lastInspectionDate: '2025-06-05',
    nextInspectionDueDate: '2027-06-30',
  },
  {
    regNr: 'DEF45G',
    customerId: SEED_CUSTOMERS[2].id,
    make: 'Volkswagen',
    model: 'Transporter',
    modelYear: 2019,
    fuelType: 'Diesel',
    firstRegistrationDate: '2019-09-20',
    lastInspectionDate: '2025-09-15',
    nextInspectionDueDate: '2026-09-30',
  },
  {
    // A personalised plate with no owner yet — registered before anyone knows
    // whose car it is (§4.2).
    regNr: 'MINBIL',
    customerId: null,
    make: 'BMW',
    model: '320d',
    modelYear: 2014,
    fuelType: 'Diesel',
    firstRegistrationDate: '2014-05-02',
    lastInspectionDate: null,
    nextInspectionDueDate: null,
  },
] as const;

/**
 * A handful of catalogue rows, upserting on stable ids (B4). Prices are
 * integer öre excluding VAT; quantities are decimal strings. Each article that
 * carries stock also gets one opening `PURCHASE` movement, so the ledger sum
 * matches the cached balance the reconciliation job checks (§8.4) — the same
 * consistency the odometer seed keeps between history and cache.
 * `HANDPAPPER` is seeded below its minimum so the low-stock view has something
 * to show.
 */
const SEED_ARTICLES = [
  {
    id: '01900000-0000-7000-8000-0000000a0001',
    movementId: '01900000-0000-7000-8000-0000000b0001',
    sku: 'OLJA-5W30-1L',
    name: 'Motorolja 5W-30 helsyntet',
    unit: 'LITRE',
    salesPriceOre: 12_900,
    purchasePriceOre: 6_400,
    minimumQuantity: '20',
    openingQuantity: '48.5',
    location: 'A1-03',
    oeNumbers: ['GM 93165557', '5W30-LL'],
  },
  {
    id: '01900000-0000-7000-8000-0000000a0002',
    movementId: '01900000-0000-7000-8000-0000000b0002',
    sku: 'FILTER-OLJA-VOLVO',
    name: 'Oljefilter Volvo 2.0D',
    unit: 'PIECE',
    salesPriceOre: 14_500,
    purchasePriceOre: 7_100,
    minimumQuantity: '8',
    openingQuantity: '12',
    location: 'B2-11',
    oeNumbers: ['31372212'],
  },
  {
    id: '01900000-0000-7000-8000-0000000a0003',
    movementId: '01900000-0000-7000-8000-0000000b0003',
    sku: 'BROMSVATSKA-DOT4',
    name: 'Bromsvätska DOT 4 (1 l)',
    unit: 'PIECE',
    salesPriceOre: 9_900,
    purchasePriceOre: 3_800,
    minimumQuantity: '6',
    openingQuantity: '5',
    location: 'A3-01',
    oeNumbers: [],
  },
  {
    id: '01900000-0000-7000-8000-0000000a0004',
    movementId: '01900000-0000-7000-8000-0000000b0004',
    sku: 'HANDPAPPER',
    name: 'Industritorkrulle',
    unit: 'PIECE',
    salesPriceOre: 21_900,
    purchasePriceOre: 12_500,
    minimumQuantity: '4',
    openingQuantity: '1',
    location: 'Lager',
    oeNumbers: [],
  },
  {
    id: '01900000-0000-7000-8000-0000000a0005',
    movementId: null,
    sku: 'ARBETE-VERKSTAD',
    name: 'Verkstadsarbete',
    unit: 'HOUR',
    salesPriceOre: 65_000,
    purchasePriceOre: null,
    minimumQuantity: '0',
    openingQuantity: '0',
    location: null,
    oeNumbers: [],
  },
] as const;

/** `(vehicleRegNr, id)` so readings upsert rather than pile up on re-run. */
const SEED_ODOMETER_READINGS = [
  {
    id: '01900000-0000-7000-8000-0000000d0001',
    regNr: 'ABC12A',
    km: 142_300,
    readAt: '2025-02-10T09:15:00.000Z',
  },
  {
    id: '01900000-0000-7000-8000-0000000d0002',
    regNr: 'ABC12A',
    km: 151_050,
    readAt: '2026-01-20T13:40:00.000Z',
  },
] as const;

/**
 * A small, clearly-labelled generic starter set (B9.1.4) — one or two rules
 * per make already in `SEED_VEHICLES`, so a fresh install shows the
 * recommendation engine actually producing advice rather than an empty table.
 * Every `sourceNote` says plainly that it is a placeholder: §7.3 makes
 * `sourceNote` a liability control, and a seeded guess dressed up as a real
 * manufacturer figure would defeat the reason the field is mandatory.
 */
const GENERIC_SOURCE_NOTE =
  'Generell riktlinje (seed) — bekräfta mot tillverkarens servicehäfte innan den används skarpt.';

const SEED_SERVICE_RULES = [
  {
    id: '01900000-0000-7000-8000-0000000e0001',
    make: 'Volvo',
    serviceType: 'SERVICE_A',
    intervalKm: 15_000,
    intervalMonths: 12,
  },
  {
    id: '01900000-0000-7000-8000-0000000e0002',
    make: 'Volvo',
    serviceType: 'TIMING_BELT',
    intervalKm: 150_000,
    intervalMonths: 120,
  },
  {
    id: '01900000-0000-7000-8000-0000000e0003',
    make: 'Toyota',
    serviceType: 'SERVICE_A',
    intervalKm: 15_000,
    intervalMonths: 12,
  },
  {
    id: '01900000-0000-7000-8000-0000000e0004',
    make: 'Volkswagen',
    serviceType: 'SERVICE_A',
    intervalKm: 30_000,
    intervalMonths: 24,
  },
  {
    id: '01900000-0000-7000-8000-0000000e0005',
    make: 'BMW',
    serviceType: 'BRAKE_FLUID',
    intervalKm: null,
    intervalMonths: 24,
  },
] as const;

/**
 * The one checklist template the Playwright suite reads instead of creating.
 *
 * Every other E2E fixture is written by the test that needs it, with a
 * timestamp in its name, so the suite is reproducible on any machine. This
 * one could not follow that rule: F11.5's template editor is not built, so
 * there is no screen a test could create a template through, and
 * `quotes-and-protocols.spec.ts` simply expects a row to be there. It existed
 * only in one developer's dev database, which made that spec quietly
 * machine-dependent — it fails on a fresh clone and in CI, and it did fail
 * the moment the PostgreSQL 18 switch recreated the dev volume. Seeding it is
 * what makes the test honest; it is not a stand-in for F11.5.
 *
 * Two items, because the spec asserts "2 punkter saknar svar.". The labels
 * are deliberately unaccented: the spec locates them with
 * `getByRole('group', { name: 'Oljeniva' })`, which compares the whole
 * accessible name, so "Oljenivå" would not match.
 */
const SEED_CHECKLIST_TEMPLATES = [
  {
    id: '01900000-0000-7000-8000-0000000f0001',
    serviceType: 'SERVICE_A',
    name: 'E2E Liten service',
    items: [
      { key: 'oljeniva', label: 'Oljeniva' },
      { key: 'bromsar', label: 'Bromsar' },
    ],
  },
] as const;

function toDateColumn(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

const prisma = createPrismaClient(env, logger);

try {
  for (const seedUser of SEED_USERS) {
    // Upsert, not create: seeding twice is a normal thing to do while
    // developing, and it must not fail on the unique email. Re-seeding also
    // restores the hard-coded name, role, password and active flag, so a
    // changed or deactivated dev account can always be put back.
    const passwordHash = await hashPassword(seedUser.password);
    await prisma.user.upsert({
      where: { email: seedUser.email },
      update: {
        name: seedUser.name,
        role: seedUser.role,
        passwordHash,
        isActive: true,
      },
      create: {
        email: seedUser.email,
        name: seedUser.name,
        role: seedUser.role,
        passwordHash,
      },
    });
  }

  await prisma.setting.upsert({
    where: { key: SETTING_KEYS.workshop },
    // Never overwrite what an administrator has saved (B16.1.4).
    update: {},
    create: { key: SETTING_KEYS.workshop, valueJson: SEED_WORKSHOP },
  });
  await prisma.setting.upsert({
    where: { key: SETTING_KEYS.openingHours },
    update: {},
    create: {
      key: SETTING_KEYS.openingHours,
      valueJson: DEFAULT_OPENING_HOURS,
    },
  });
  await prisma.setting.upsert({
    where: { key: SETTING_KEYS.operational },
    update: {},
    create: {
      key: SETTING_KEYS.operational,
      valueJson: DEFAULT_OPERATIONAL_SETTINGS,
    },
  });

  for (const customer of SEED_CUSTOMERS) {
    const shared = {
      type: customer.type,
      name: customer.name,
      phone: customer.phone,
      phoneNormalised: normalisePhone(customer.phone),
      email: customer.email,
      address: customer.address,
      orgNumber: customer.orgNumber,
    };
    await prisma.customer.upsert({
      where: { id: customer.id },
      update: shared,
      create: { id: customer.id, ...shared },
    });
  }

  for (const vehicle of SEED_VEHICLES) {
    const registrationNumber = normaliseRegNr(vehicle.regNr);
    const shared = {
      registrationNumberDisplay: formatRegNrForDisplay(vehicle.regNr),
      isNonStandardPlate: isNonStandardPlate(registrationNumber),
      customerId: vehicle.customerId,
      make: vehicle.make,
      model: vehicle.model,
      modelYear: vehicle.modelYear,
      fuelType: vehicle.fuelType,
      firstRegistrationDate:
        vehicle.firstRegistrationDate === null
          ? null
          : toDateColumn(vehicle.firstRegistrationDate),
      lastInspectionDate:
        vehicle.lastInspectionDate === null
          ? null
          : toDateColumn(vehicle.lastInspectionDate),
      nextInspectionDueDate:
        vehicle.nextInspectionDueDate === null
          ? null
          : toDateColumn(vehicle.nextInspectionDueDate),
    };
    await prisma.vehicle.upsert({
      where: { registrationNumber },
      update: shared,
      create: { registrationNumber, ...shared },
    });
  }

  for (const reading of SEED_ODOMETER_READINGS) {
    const vehicle = await prisma.vehicle.findUniqueOrThrow({
      where: { registrationNumber: normaliseRegNr(reading.regNr) },
      select: { id: true },
    });
    const shared = {
      vehicleId: vehicle.id,
      km: reading.km,
      readAt: new Date(reading.readAt),
      source: 'MANUAL',
    } as const;
    await prisma.odometerReading.upsert({
      where: { id: reading.id },
      update: shared,
      create: { id: reading.id, ...shared },
    });
  }

  // Keep the vehicle cache column consistent with the seeded history.
  for (const vehicle of SEED_VEHICLES) {
    const newest = await prisma.odometerReading.findFirst({
      where: { vehicle: { registrationNumber: normaliseRegNr(vehicle.regNr) } },
      orderBy: [{ readAt: 'desc' }, { km: 'desc' }],
      select: { km: true },
    });
    if (newest !== null) {
      await prisma.vehicle.update({
        where: { registrationNumber: normaliseRegNr(vehicle.regNr) },
        data: { lastKnownOdometerKm: newest.km },
      });
    }
  }

  const seedAdmin = await prisma.user.findUniqueOrThrow({
    where: { email: SEED_FIRST_ADMIN.email },
    select: { id: true },
  });

  for (const article of SEED_ARTICLES) {
    const shared = {
      name: article.name,
      unit: article.unit,
      salesPriceOre: article.salesPriceOre,
      purchasePriceOre: article.purchasePriceOre,
      minimumQuantity: article.minimumQuantity,
      stockQuantity: article.openingQuantity,
      location: article.location,
      oeNumbers: [...article.oeNumbers],
    };
    await prisma.article.upsert({
      where: { id: article.id },
      update: shared,
      create: { id: article.id, sku: article.sku, ...shared },
    });

    if (article.movementId !== null) {
      const movement = {
        articleId: article.id,
        type: 'PURCHASE',
        quantity: article.openingQuantity,
        balanceAfter: article.openingQuantity,
        userId: seedAdmin.id,
        note: 'Ingående lagersaldo (seed)',
        occurredAt: new Date('2026-01-02T08:00:00.000Z'),
      } as const;
      await prisma.stockMovement.upsert({
        where: { id: article.movementId },
        update: movement,
        create: { id: article.movementId, ...movement },
      });
    }
  }

  for (const rule of SEED_SERVICE_RULES) {
    const shared = {
      make: rule.make,
      serviceType: rule.serviceType,
      intervalKm: rule.intervalKm,
      intervalMonths: rule.intervalMonths,
      sourceNote: GENERIC_SOURCE_NOTE,
      createdByUserId: seedAdmin.id,
    };
    await prisma.serviceRule.upsert({
      where: { id: rule.id },
      update: shared,
      create: { id: rule.id, ...shared },
    });
  }

  for (const template of SEED_CHECKLIST_TEMPLATES) {
    // `parse`, not a cast: `itemsJson` is an untyped `Json` column, so the
    // shared schema is the only thing that can state what belongs in it. If
    // `ChecklistTemplateItem` ever gains a field, this fails here rather than
    // writing a row the protocol screen cannot read.
    const shared = {
      serviceType: template.serviceType,
      name: template.name,
      itemsJson: template.items.map((item) =>
        checklistTemplateItemSchema.parse(item),
      ),
    };
    await prisma.checklistTemplate.upsert({
      where: { id: template.id },
      update: shared,
      create: { id: template.id, ...shared },
    });
  }

  // B9.4.2: recomputing now is exactly what an odometer update or a work
  // order completion would trigger in normal use — running it here means a
  // fresh install shows real advice instead of an empty table.
  for (const vehicle of SEED_VEHICLES) {
    const row = await prisma.vehicle.findUniqueOrThrow({
      where: { registrationNumber: normaliseRegNr(vehicle.regNr) },
      select: { id: true },
    });
    await recomputeRecommendationsForVehicle(prisma, row.id);
  }

  logger.info(
    {
      // Addresses only: the passwords live in .env and stay out of the log.
      users: SEED_USERS.map((user) => user.email),
      customers: SEED_CUSTOMERS.length,
      vehicles: SEED_VEHICLES.length,
      articles: SEED_ARTICLES.length,
      serviceRules: SEED_SERVICE_RULES.length,
      checklistTemplates: SEED_CHECKLIST_TEMPLATES.length,
    },
    'Seed complete — staff, settings, customers, vehicles, articles, ' +
      'service rules and checklist templates ready (B2–B4, B9).',
  );
} finally {
  await prisma.$disconnect();
}
