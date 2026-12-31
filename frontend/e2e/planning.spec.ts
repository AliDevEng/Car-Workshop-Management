import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addStockholmDays,
  bookingWithRelationsSchema,
  calendarResponseSchema,
  stockholmDate,
  stockholmDayStart,
  stockholmWallClockToUtc,
  type BookingWithRelations,
} from 'shared';
import { createMechanic, csrfHeaders } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';
import { pickStartTime } from './pickers';

/**
 * Planering (F13.5, F13.6): the views, the queue, colliding bookings, and what
 * happens to a form when something goes wrong. Everything is written to the
 * real API; only a failure that cannot be provoked is made up.
 *
 * Each test has a week of its own far ahead, so that none of them sees another
 * one's bookings, or an earlier run's.
 */

const RUN = Math.floor(Math.random() * 40);
let weeksUsed = 0;
function ownDay(): string {
  weeksUsed += 1;
  const week = RUN * 100 + (test.info().workerIndex % 10) * 10 + weeksUsed;
  return addStockholmDays(stockholmDate(new Date()), 60 + week * 7);
}

async function login(page: Page): Promise<void> {
  await page.goto('/admin/logga-in?returnTo=%2Fadmin');
  await page.getByLabel('E-post').fill(ADMIN_EMAIL);
  await page.getByLabel('Lösenord').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

function uniquePhone(): string {
  return `070-${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
}

async function createBooking(
  page: Page,
  {
    name,
    day,
    from,
    to,
    assignedUserId,
  }: {
    readonly name: string;
    readonly day: string;
    readonly from: string;
    readonly to: string;
    readonly assignedUserId?: string;
  },
): Promise<BookingWithRelations> {
  const response = await page.request.post('/api/bookings', {
    headers: await csrfHeaders(page),
    data: {
      startsAt: stockholmWallClockToUtc(`${day}T${from}`).toISOString(),
      endsAt: stockholmWallClockToUtc(`${day}T${to}`).toISOString(),
      customer: { mode: 'NEW', name, phone: uniquePhone() },
      vehicle: { mode: 'NONE' },
      ...(assignedUserId === undefined ? {} : { assignedUserId }),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return bookingWithRelationsSchema.parse(await response.json());
}

async function readBooking(
  page: Page,
  day: string,
  id: string,
): Promise<BookingWithRelations | undefined> {
  const from = stockholmDayStart(day).toISOString();
  const response = await page.request.get(
    `/api/bookings?from=${from}&to=${from}`,
  );
  return calendarResponseSchema
    .parse(await response.json())
    .data.find((booking) => booking.id === id);
}

const queue = (page: Page): Locator =>
  page.getByRole('region', { name: 'Ej tilldelade' });
const block = (page: Page, booking: BookingWithRelations): Locator =>
  page.locator(`#booking-${booking.id}`);

test('the inbox is a section of its own, and each view has an address', async ({
  page,
}) => {
  await login(page);
  await page.goto('/admin/bokningar');
  await expect(page.getByRole('tab')).toHaveText([
    'Kalender',
    /^Förfrågningar/,
  ]);
  for (const [name, vy] of [
    ['Dag', 'dag'],
    ['Lista', 'lista'],
    ['Vecka', 'vecka'],
  ] as const) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`vy=${vy}`));
  }
  const heading = page.getByRole('heading', { level: 2 });
  const thisWeek = (await heading.textContent()) ?? '';
  await page.getByRole('button', { name: 'Nästa vecka' }).click();
  await expect(page).toHaveURL(/date=/);
  await expect(heading).not.toHaveText(thisWeek);
  const address = page.url();
  const title = (await heading.textContent()) ?? '';
  await page.reload();
  await expect(page).toHaveURL(address);
  await expect(heading).toHaveText(title);

  // Stepping through weeks is not something Back has to undo.
  await page.goBack();
  await expect(page).toHaveURL(/\/admin$/);
});

test('an unassigned booking is in the queue and nowhere else, in every view', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  const mechanic = await createMechanic(page);
  const untaken = await createBooking(page, {
    name: 'E2E Ingen Mekaniker',
    day,
    from: '13:00',
    to: '14:00',
  });
  const taken = await createBooking(page, {
    name: 'E2E Har Mekaniker',
    day,
    from: '13:00',
    to: '14:00',
    assignedUserId: mechanic.id,
  });

  for (const vy of ['dag', 'vecka', 'lista']) {
    await page.goto(`/admin/bokningar?vy=${vy}&date=${day}`);
    await expect(
      queue(page).getByText(untaken.customer.name),
      vy,
    ).toBeVisible();
    await expect(page.getByText(untaken.customer.name), vy).toHaveCount(1);
    await expect(block(page, taken), vy).toHaveCount(1);
    await expect(queue(page).getByText(taken.customer.name)).toHaveCount(0);
  }

  // Somebody else's filter hides the assigned one and keeps the queue.
  const other = await createMechanic(page);
  await page.goto(
    `/admin/bokningar?vy=dag&date=${day}&assignedUserId=${other.id}`,
  );
  await expect(queue(page).getByText(untaken.customer.name)).toBeVisible();
  await expect(block(page, taken)).toHaveCount(0);

  // Giving it to somebody, without dragging, moves it out of the queue.
  await page.goto(`/admin/bokningar?vy=lista&date=${day}`);
  await block(page, untaken).click();
  const sheet = page.getByRole('dialog', { name: untaken.customer.name });
  await sheet.getByRole('combobox', { name: 'Mekaniker' }).click();
  await page.getByRole('option', { name: 'E2E Mekaniker' }).last().click();
  await sheet.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(queue(page).getByText(untaken.customer.name)).toHaveCount(0);
  await expect(block(page, untaken)).toBeFocused();
});

for (const total of [6, 10]) {
  test(`${String(total)} bookings at once: some are drawn, the rest are listed`, async ({
    page,
  }) => {
    test.slow();
    await login(page);
    const day = ownDay();
    const all: BookingWithRelations[] = [];
    for (let number = 1; number <= total; number += 1) {
      const mechanic = await createMechanic(page);
      all.push(
        await createBooking(page, {
          name: `E2E Samtidig ${String(number)} med ett ganska långt namn`,
          day,
          from: '10:00',
          to: '12:00',
          assignedUserId: mechanic.id,
        }),
      );
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/admin/bokningar?vy=vecka&date=${day}`);

    const more = page.getByRole('button', { name: /^\+\d+ bokning/ });
    await expect(more).toHaveCount(1);
    const drawn = page.locator('[id^="booking-"]');
    const hidden = Number(/\d+/.exec((await more.textContent()) ?? '')?.[0]);
    expect((await drawn.count()) + hidden).toBe(total);

    // Beside each other, and wide enough to read.
    const boxes = await Promise.all(
      [...(await drawn.all()), more].map((item) => item.boundingBox()),
    );
    const edges = boxes
      .map((box) => ({ left: box?.x ?? 0, width: box?.width ?? 0 }))
      .toSorted((a, b) => a.left - b.left);
    let reached = 0;
    for (const { left, width } of edges) {
      expect(width).toBeGreaterThan(55);
      expect(left).toBeGreaterThanOrEqual(reached - 1);
      reached = left + width;
    }

    // The list has every one of them, with the whole name, and opens it.
    await more.click();
    const list = page.getByRole('dialog');
    await expect(list.getByRole('listitem')).toHaveCount(total);
    for (const booking of all) {
      await expect(list.getByText(booking.customer.name)).toBeVisible();
    }
    const last = all.at(-1)?.customer.name ?? '';
    await list.getByRole('button', { name: new RegExp(last) }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: last })).toBeVisible();

    // A link to one that is not drawn opens it, rather than nothing.
    await page.goto('/admin');
    const lastId = all.at(-1)?.id ?? '';
    await page.goto(`/admin/bokningar?vy=vecka&date=${day}#booking-${lastId}`);
    await expect(page.getByRole('heading', { name: last })).toBeVisible();
  });
}

test('on a phone the list comes first and the grid can be chosen', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  const mechanic = await createMechanic(page);
  const booking = await createBooking(page, {
    name: 'E2E Telefonlista',
    day,
    from: '10:00',
    to: '11:00',
    assignedUserId: mechanic.id,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/admin/bokningar?date=${day}#booking-${booking.id}`);
  await expect(
    page.getByRole('button', { name: 'Lista', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(block(page, booking)).toBeFocused();

  // Full screen, and Back closes it.
  await block(page, booking).click();
  const sheet = page.getByRole('dialog', { name: booking.customer.name });
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await sheet.boundingBox())?.width).toBe(390);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(block(page, booking)).toBeFocused();

  await page.getByRole('button', { name: 'Vecka', exact: true }).click();
  await expect(page.getByRole('button', { name: /Visa dagen$/ })).toHaveCount(
    7,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('a collision is refused by the database, and the form keeps the input', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  const mechanic = await createMechanic(page);
  await createBooking(page, {
    name: 'E2E Var Först',
    day,
    from: '10:00',
    to: '12:00',
    assignedUserId: mechanic.id,
  });
  // The calendar says the time is free, as it did for whoever read it before
  // the other booking was made.
  await page.route('**/api/bookings?*', async (route) => {
    await route.fulfill({
      json: {
        data: [],
        from: stockholmDayStart(day).toISOString(),
        to: stockholmDayStart(day).toISOString(),
      },
    });
  });
  await page.goto(
    `/admin/bokningar?vy=dag&date=${day}&assignedUserId=${mechanic.id}`,
  );
  await page.getByRole('button', { name: 'Ny bokning' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny bokning' });
  await expect(sheet.getByLabel('Namn')).toBeFocused();
  await sheet.getByLabel('Namn').fill('E2E Kom Tvåa');
  await sheet.getByLabel('Telefon').fill('070-111 22 33');
  await pickStartTime(page, '11:00');
  await expect(sheet.getByText(/är ledig 11:00–12:00/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Skapa bokning' }).click();

  await expect(sheet.getByRole('alert')).toContainText('Inget är sparat');
  await expect(sheet.getByLabel('Namn')).toHaveValue('E2E Kom Tvåa');
  await expect(sheet.getByLabel('Telefon')).toHaveValue('070-111 22 33');
  await expect(sheet.getByLabel('Starttid')).toContainText('11:00');
});

test('without an answer from the calendar no time is called free', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  await page.goto(`/admin/bokningar?vy=dag&date=${day}`);
  await expect(queue(page)).toBeVisible();
  const mechanic = await createMechanic(page);
  await page.route('**/api/bookings?*', (route) => route.abort());
  await page.goto(
    `/admin/bokningar?vy=dag&date=${day}&ny=1&assignedUserId=${mechanic.id}`,
  );
  const sheet = page.getByRole('dialog', { name: 'Ny bokning' });
  await expect(sheet.getByText(/vet inte om tiden är ledig/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(sheet.getByText(/är ledig \d/)).toHaveCount(0);

  await page.unroute('**/api/bookings?*');
  await sheet.getByRole('button', { name: 'Försök igen' }).click();
  await expect(sheet.getByText(/är ledig \d/)).toBeVisible();

  // The answer from a moment ago does not count once the connection is gone.
  await page.context().setOffline(true);
  await expect(sheet.getByText(/vet inte om tiden är ledig/)).toBeVisible();
  await expect(sheet.getByText(/är ledig \d/)).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(sheet.getByText(/är ledig \d/)).toBeVisible();
});

test('a busy mechanic is named with the next free time, one tap away', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  const mechanic = await createMechanic(page);
  await createBooking(page, {
    name: 'E2E Upptar Tiden',
    day,
    from: '10:00',
    to: '12:00',
    assignedUserId: mechanic.id,
  });
  await page.goto(
    `/admin/bokningar?vy=dag&date=${day}&ny=1&assignedUserId=${mechanic.id}`,
  );
  const sheet = page.getByRole('dialog', { name: 'Ny bokning' });
  await pickStartTime(page, '11:00');
  await expect(
    sheet.getByText(/är upptagen 10:00–12:00 med .*E2E Upptar Tiden/),
  ).toBeVisible();
  await sheet.getByRole('button', { name: /nästa lediga tid, 12:00/ }).click();
  await expect(sheet.getByText(/är ledig 12:00–13:00/)).toBeVisible();
});

test('what is written is asked about before it is thrown away', async ({
  page,
}) => {
  await login(page);
  await page.goto('/admin/bokningar?vy=vecka');
  await page.getByRole('button', { name: 'Ny bokning' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny bokning' });
  await sheet.getByLabel('Namn').fill('E2E Halvskriven');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Fortsätt redigera' }).click();
  // Closed for good, not on its way: a closing dialog takes the next Escape.
  await expect(
    page.getByRole('heading', { name: 'Kasta det du har skrivit?' }),
  ).toHaveCount(0);
  await expect(sheet.getByLabel('Namn')).toHaveValue('E2E Halvskriven');

  // Back asks the same thing, in the browser's own box.
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(/ny=1/);
  await expect(sheet.getByLabel('Namn')).toHaveValue('E2E Halvskriven');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kasta ändringarna' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/ny=1/);
  await expect(page.getByRole('button', { name: 'Ny bokning' })).toBeFocused();
});

test('dragging moves a booking at once, and back when it is refused', async ({
  page,
}) => {
  await login(page);
  const day = ownDay();
  const { id: assignedUserId } = await createMechanic(page);
  const moved = await createBooking(page, {
    name: 'E2E Dras Iväg',
    day,
    from: '13:00',
    to: '13:45',
    assignedUserId,
  });
  await createBooking(page, {
    name: 'E2E Sitter Kvar',
    day,
    from: '16:00',
    to: '17:00',
    assignedUserId,
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`/admin/bokningar?vy=vecka&date=${day}`);

  async function dragHours(hours: number): Promise<void> {
    await block(page, moved).evaluate((element) => {
      element.scrollIntoView({ block: 'center' });
    });
    const box = await block(page, moved).boundingBox();
    const x = (box?.x ?? 0) + 12;
    const y = (box?.y ?? 0) + 8;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // A half hour is 36 px with a mouse.
    await page.mouse.move(x, y + hours * 36, { steps: 4 });
    await page.mouse.move(x, y + hours * 72, { steps: 4 });
    await page.mouse.up();
  }

  await dragHours(1);
  await expect(page.getByText('Bokningen är flyttad.')).toBeVisible();
  const saved = await readBooking(page, day, moved.id);
  const at = (time: string) =>
    stockholmWallClockToUtc(`${day}T${time}`).toISOString();
  // Forty-five minutes is not one of the usual lengths, and is kept.
  expect(saved?.startsAt).toBe(at('14:00'));
  expect(saved?.endsAt).toBe(at('14:45'));
  expect(saved?.assignedUserId).toBe(assignedUserId);

  await dragHours(2);
  await expect(page.getByText(/krockar med en annan bokning/)).toBeVisible();
  await expect(block(page, moved)).toContainText('14:00');
  expect((await readBooking(page, day, moved.id))?.startsAt).toBe(at('14:00'));

  // Opening it changes nothing, so there is nothing to save.
  await block(page, moved).click();
  const sheet = page.getByRole('dialog', { name: moved.customer.name });
  await expect(sheet.getByRole('combobox', { name: 'Längd' })).toHaveText(
    '45 min',
  );
  await expect(
    sheet.getByRole('button', { name: 'Spara ändringar' }),
  ).toBeDisabled();

  // The same refusal reached through the form, which stays as it was filled in.
  await pickStartTime(page, '16:00');
  await sheet.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Inget är sparat');
  await expect(sheet.getByLabel('Starttid')).toContainText('16:00');
});

test('a booking started from a customer has them chosen', async ({ page }) => {
  await login(page);
  const day = ownDay();
  const { customer } = await createBooking(page, {
    name: 'E2E Ringer Igen',
    day,
    from: '08:00',
    to: '09:00',
  });
  await page.goto(`/admin/kunder/${customer.id}`);
  await page.getByRole('link', { name: 'Ny bokning' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny bokning' });
  await expect(sheet.getByText(customer.name)).toBeVisible();
  await sheet.getByRole('button', { name: 'Lägg till fordon' }).click();
  await expect(
    sheet.getByText('Kunden har inga fordon i registret.'),
  ).toBeVisible();
});
