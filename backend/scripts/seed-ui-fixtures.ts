import { pino } from 'pino';
import {
  addStockholmDays,
  formatRegNrForDisplay,
  isNonStandardPlate,
  normalisePhone,
  normaliseRegNr,
  stockholmDate,
  stockholmWallClockToUtc,
  type BookingStatus,
  type QuoteStatus,
  type WorkOrderStatus,
} from 'shared';
import { z } from 'zod';
import { loadDotEnv } from '../src/config/dotenv.js';
import { loadEnv } from '../src/config/env.js';
import { nextDocumentNumber } from '../src/lib/document-numbering.js';
import { hashPassword } from '../src/lib/password.js';
import { createPrismaClient } from '../src/lib/prisma.js';

/**
 * The two controlled datasets the admin panel is looked at with
 * (frontend/ADMIN_PANEL_REDESIGN.md §14.1): an ordinary working day, and a
 * crowded one with long names, odd plates and more of everything than fits.
 *
 * Run it on a database of its own, after the migrations and the ordinary
 * seed. The name decides the dataset: `…_ui_normal` or `…_ui_stress`. Any
 * other name is refused, so the developer's database cannot be filled with
 * it by mistake. Everything is dated relative to today, because the start
 * page is about today.
 *
 *   DATABASE_URL=…/mr_automotive_ui_normal \
 *     pnpm --filter backend exec tsx scripts/seed-ui-fixtures.ts
 *
 * Quotes are written without a PDF: nothing here opens one.
 */

loadDotEnv();
const env = loadEnv();
const logger = pino({ level: env.LOG_LEVEL });

const datasetName = /_ui_(normal|stress)$/.exec(
  new URL(env.DATABASE_URL).pathname,
)?.[1];
if (datasetName === undefined || env.NODE_ENV === 'production') {
  logger.fatal(
    'Refusing to run: the database name must end in _ui_normal or _ui_stress.',
  );
  process.exit(1);
}
const stress = datasetName === 'stress';

const password = z.string().parse(env.SEED_ADMIN_1_PASSWORD);
const today = stockholmDate(new Date());
const year = Number(today.slice(0, 4));

const at = (time: string, dayOffset = 0): Date =>
  stockholmWallClockToUtc(`${addStockholmDays(today, dayOffset)}T${time}`);
const daysAgo = (days: number): Date => at('09:15', -days);

const MECHANICS = [
  { email: 'mekaniker.ett@example.se', name: 'Björn Bergström' },
  {
    email: 'mekaniker.tva@example.se',
    name: stress
      ? 'Maximiliana Alexandersson-Wennerström af Ekenstam'
      : 'Sara Lind',
  },
] as const;

const PEOPLE = [
  'Erik Johansson',
  'Fatima Ali',
  'Göran Öberg',
  'Hanna Åkesson',
  'Ivar Nilsson',
  'Johanna Persson',
] as const;
const LONG_COMPANY =
  'Norra Skånes Budtransporter & Lastbilsservice i Eslöv med omnejd AB';
const CARS = [
  ['Volvo', 'V60'],
  ['Saab', '9-3'],
  ['Kia', 'Ceed'],
  ['Ford', 'Focus'],
  ['Mercedes-Benz', 'Sprinter 316 CDI Automatic Lång Hög'],
] as const;

function pick<T>(values: readonly T[], index: number): T {
  const value = values[index % values.length];
  if (value === undefined) {
    throw new Error('Nothing to pick from.');
  }
  return value;
}

type OrderSpec = {
  readonly status: WorkOrderStatus;
  /** Index into MECHANICS; `null` is work nobody has taken. */
  readonly mechanic: number | null;
  readonly description: string;
  readonly quote?: QuoteStatus;
};

const NORMAL_ORDERS: readonly OrderSpec[] = [
  { status: 'IN_PROGRESS', mechanic: 0, description: 'Byte av bromsar fram' },
  {
    status: 'AWAITING_PARTS',
    mechanic: 0,
    description: 'Byte av kamrem',
    quote: 'ACCEPTED',
  },
  { status: 'IN_PROGRESS', mechanic: 1, description: 'Felsökning, motorlampa' },
  { status: 'READY_FOR_PICKUP', mechanic: 1, description: 'Årsservice' },
  {
    status: 'IN_PROGRESS',
    mechanic: null,
    description: 'Däckbyte',
    quote: 'SENT',
  },
  { status: 'DRAFT', mechanic: null, description: 'Kontroll av koppling' },
  {
    status: 'COMPLETED',
    mechanic: 0,
    description: 'Oljebyte',
    quote: 'EXPIRED',
  },
  { status: 'CANCELLED', mechanic: 1, description: 'Avbokad service' },
];

const STRESS_STATUSES: readonly WorkOrderStatus[] = [
  'IN_PROGRESS',
  'IN_PROGRESS',
  'AWAITING_PARTS',
  'READY_FOR_PICKUP',
  'DRAFT',
  'COMPLETED',
];
const STRESS_ORDERS: readonly OrderSpec[] = Array.from(
  { length: 130 },
  (_, index) => ({
    status: pick(STRESS_STATUSES, index),
    mechanic: pick([0, 1, null], Math.floor(index / 6)),
    description:
      index % 4 === 0
        ? 'Kunden hör ett återkommande gnisslande ljud från vänster framhjul vid inbromsning i låg fart, särskilt på morgonen'
        : 'Service och genomgång',
  }),
);

type BookingSpec = {
  readonly start: string;
  readonly end: string;
  readonly mechanic: number | null;
  readonly status: BookingStatus;
  readonly withoutVehicle?: boolean;
};

const NORMAL_BOOKINGS: readonly BookingSpec[] = [
  { start: '08:00', end: '09:30', mechanic: 0, status: 'IN_PROGRESS' },
  { start: '09:00', end: '10:00', mechanic: 1, status: 'DONE' },
  { start: '10:00', end: '11:00', mechanic: null, status: 'SCHEDULED' },
  {
    start: '13:00',
    end: '15:00',
    mechanic: 0,
    status: 'SCHEDULED',
    withoutVehicle: true,
  },
];
// Two full lanes, and twelve unassigned bookings on top of one another.
const STRESS_BOOKINGS: readonly BookingSpec[] = [
  ...[0, 1].flatMap((mechanic) =>
    ['08', '09', '10', '11', '13', '14', '15'].map((hour) => ({
      start: `${hour}:00`,
      end: `${hour}:45`,
      mechanic,
      status: 'SCHEDULED' as const,
    })),
  ),
  ...Array.from({ length: 12 }, (_, index) => ({
    start: '10:00',
    end: index % 2 === 0 ? '11:00' : '12:30',
    mechanic: null,
    status: 'SCHEDULED' as const,
    withoutVehicle: index % 3 === 0,
  })),
];

const prisma = createPrismaClient(env, logger);

try {
  if ((await prisma.workOrder.count()) > 0) {
    throw new Error('This database already has work in it. Create it anew.');
  }

  const passwordHash = await hashPassword(password);
  const mechanicIds: string[] = [];
  for (const mechanic of MECHANICS) {
    const { id } = await prisma.user.create({
      data: { ...mechanic, role: 'MECHANIC', passwordHash },
    });
    mechanicIds.push(id);
  }
  const mechanicId = (index: number | null): string | null =>
    index === null ? null : pick(mechanicIds, index);

  const cars: { customerId: string; vehicleId: string }[] = [];
  for (let index = 0; index < (stress ? 40 : PEOPLE.length); index += 1) {
    const isLong = stress && index % 5 === 0;
    const phone = `070-555 ${String(10 + index)} 00`;
    const customer = await prisma.customer.create({
      data: {
        type: isLong ? 'COMPANY' : 'PRIVATE',
        name: isLong ? LONG_COMPANY : pick(PEOPLE, index),
        phone,
        phoneNormalised: normalisePhone(phone),
      },
    });
    const typed = isLong
      ? `WÅMÄW${String(index)}`
      : `KLM${String(100 + index)}`;
    const registrationNumber = normaliseRegNr(typed);
    const [make, model] = pick(CARS, index);
    const vehicle = await prisma.vehicle.create({
      data: {
        registrationNumber,
        registrationNumberDisplay: formatRegNrForDisplay(typed),
        isNonStandardPlate: isNonStandardPlate(registrationNumber),
        customerId: customer.id,
        make,
        model,
      },
    });
    cars.push({ customerId: customer.id, vehicleId: vehicle.id });
  }

  const bookings = stress ? STRESS_BOOKINGS : NORMAL_BOOKINGS;
  const startedBookings: { id: string; car: (typeof cars)[number] }[] = [];
  for (const [index, spec] of bookings.entries()) {
    const car = pick(cars, index);
    const booking = await prisma.booking.create({
      data: {
        customerId: car.customerId,
        vehicleId: spec.withoutVehicle === true ? null : car.vehicleId,
        startsAt: at(spec.start),
        endsAt: at(spec.end),
        assignedUserId: mechanicId(spec.mechanic),
        status: spec.status,
      },
    });
    if (spec.status === 'IN_PROGRESS' || spec.status === 'DONE') {
      startedBookings.push({ id: booking.id, car });
    }
  }

  const orders = stress ? STRESS_ORDERS : NORMAL_ORDERS;
  for (const [index, spec] of orders.entries()) {
    // The first orders are the work the started bookings turned into.
    const started = startedBookings[index];
    const car = started?.car ?? pick(cars, index);
    await prisma.$transaction(async (tx) => {
      const order = await tx.workOrder.create({
        data: {
          number:
            spec.status === 'DRAFT'
              ? null
              : await nextDocumentNumber(tx, 'AO', year),
          bookingId: started?.id ?? null,
          customerId: car.customerId,
          vehicleId: car.vehicleId,
          status: spec.status,
          assignedUserId: mechanicId(spec.mechanic),
          description: spec.description,
          completedAt: spec.status === 'COMPLETED' ? daysAgo(1) : null,
          createdAt: new Date(daysAgo(3).getTime() + index * 60_000),
        },
      });
      if (spec.quote !== undefined) {
        await tx.quote.create({
          data: {
            workOrderId: order.id,
            number: await nextDocumentNumber(tx, 'OF', year),
            status: spec.quote,
            validUntil: new Date(
              `${addStockholmDays(today, spec.quote === 'EXPIRED' ? -2 : 20)}T00:00:00.000Z`,
            ),
            netOre: 100_000,
            vatOre: 25_000,
            grossOre: 125_000,
            roundingOre: 0,
            sentAt: daysAgo(3),
          },
        });
      }
    });
  }

  const requestCount = stress ? 17 : 3;
  for (let index = 0; index < requestCount; index += 1) {
    await prisma.bookingRequest.create({
      data: {
        customerName:
          stress && index % 4 === 0 ? LONG_COMPANY : pick(PEOPLE, index + 2),
        phone: `073-555 ${String(10 + index)} 00`,
        regNr: index % 3 === 0 ? null : `NOP${String(100 + index)}`,
        requestedDate:
          index % 2 === 0
            ? new Date(`${addStockholmDays(today, 4)}T00:00:00.000Z`)
            : null,
        serviceTypeIds: [],
        message: 'Bilen drar åt höger. Kan ni titta på det?',
        submittedAt: daysAgo(index + 1),
      },
    });
  }

  if (stress) {
    // Negative stock is a real state: a part used before it was booked in.
    const article = await prisma.article.findFirstOrThrow({
      orderBy: { sku: 'asc' },
    });
    await prisma.article.update({
      where: { id: article.id },
      data: { stockQuantity: '-3', minimumQuantity: '5' },
    });
  }

  logger.info(
    {
      dataset: datasetName,
      date: today,
      mechanics: MECHANICS.map((mechanic) => mechanic.email),
      bookings: bookings.length,
      workOrders: orders.length,
      bookingRequests: requestCount,
    },
    'UI fixtures ready. The mechanics sign in with SEED_ADMIN_1_PASSWORD.',
  );
} finally {
  await prisma.$disconnect();
}
