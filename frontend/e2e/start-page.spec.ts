import { expect, test, type Page } from '@playwright/test';
import {
  addStockholmDays,
  bookingWithRelationsSchema,
  customerSchema,
  stockholmDate,
  stockholmWallClockToUtc,
  vehicleSchema,
  workOrderResponseSchema,
  type BookingRequest,
  type SearchResponse,
} from 'shared';
import { createMechanic, csrfHeaders } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';

/**
 * The start page and the global search (F13.1–F13.4): whose work is shown, the
 * way to work nobody has taken, and what a shared device remembers.
 */

const RECENT_KEY = 'mrauto.recentSearches';
const SEARCH_PLACEHOLDER = 'Sök på namn, telefon, regnr eller nummer';

interface Account {
  readonly email: string;
  readonly password: string;
}
const ADMIN: Account = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD };

async function login(page: Page, account: Account = ADMIN): Promise<void> {
  await page.goto('/admin/logga-in?returnTo=%2Fadmin');
  await page.getByLabel('E-post').fill(account.email);
  await page.getByLabel('Lösenord').fill(account.password);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function post(page: Page, path: string, data: unknown): Promise<unknown> {
  const response = await page.request.post(`/api${path}`, {
    headers: await csrfHeaders(page),
    data,
  });
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json();
}

const LETTERS = 'ABCDEFGHJKLMNOPRSTUWXYZ';
function uniquePlate(): string {
  const letter = () => LETTERS[Math.floor(Math.random() * LETTERS.length)];
  const digits = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return `${letter() ?? 'A'}${letter() ?? 'A'}${letter() ?? 'A'}${digits}`;
}

/** An order that has started, and so has a number. */
async function createStartedOrder(
  page: Page,
  description: string,
  assignedUserId?: string,
) {
  const customer = customerSchema.parse(
    await post(page, '/customers', {
      type: 'PRIVATE',
      name: `E2E Startsida ${description}`,
      phone: '070-555 44 33',
    }),
  );
  const vehicle = vehicleSchema.parse(
    await post(page, '/vehicles', {
      registrationNumber: uniquePlate(),
      customerId: customer.id,
      make: 'Testmärke',
      model: 'Testmodell',
    }),
  );
  const { workOrder: draft } = workOrderResponseSchema.parse(
    await post(page, '/work-orders', {
      customerId: customer.id,
      vehicleId: vehicle.id,
      description,
      ...(assignedUserId === undefined ? {} : { assignedUserId }),
    }),
  );
  const { workOrder } = workOrderResponseSchema.parse(
    await post(page, `/work-orders/${draft.id}/status`, {
      status: 'IN_PROGRESS',
      version: draft.version,
    }),
  );
  return { workOrder, customer, vehicle };
}

function panel(page: Page, name: string) {
  return page
    .getByRole('heading', { level: 2, name })
    .locator('xpath=ancestor::section[1]');
}

function storedSearches(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), RECENT_KEY);
}

test('a mechanic starts with their own work and can see the whole workshop', async ({
  page,
}) => {
  await login(page);
  const mechanic = await createMechanic(page);
  const stamp = String(Date.now());
  const mine = await createStartedOrder(page, `mitt ${stamp}`, mechanic.id);
  const untaken = await createStartedOrder(page, `ledigt ${stamp}`);
  await expect(
    page.getByRole('button', { name: 'Hela verkstaden' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.context().clearCookies();
  await login(page, mechanic);

  await expect(
    page.getByRole('button', { name: 'Mina arbeten' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const own = panel(page, 'Mina arbetsordrar');
  await expect(own.getByText(`mitt ${stamp}`)).toBeVisible();
  await expect(own.getByText('1 aktiv')).toBeVisible();
  await expect(own.getByText(`ledigt ${stamp}`)).toHaveCount(0);

  // The list behind the count is narrowed the same way.
  await own.getByRole('link', { name: 'Öppna arbetsordrarna' }).click();
  await expect(page).toHaveURL(new RegExp(`assignedUserId=${mechanic.id}`));
  await expect(
    page.getByRole('table').getByText(mine.workOrder.number ?? 'saknas'),
  ).toBeVisible();

  // Work nobody has taken is one click away, in the mechanic's own view.
  await page.goto('/admin');
  await page.getByRole('link', { name: /Arbetsordrar utan mekaniker/ }).click();
  await expect(page).toHaveURL(/assignedUserId=unassigned/);
  await expect(page.getByLabel('Filtrera på mekaniker')).toContainText(
    'Ej tilldelade',
  );
  await expect(
    page.getByRole('table').getByText(untaken.workOrder.number ?? 'saknas'),
  ).toBeVisible();

  // The choice is in the address, so it survives a reload.
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Hela verkstaden' }).click();
  await expect(page).toHaveURL(/\/admin\?vy=verkstaden$/);
  await expect(
    panel(page, 'Aktiva arbetsordrar').getByText(`ledigt ${stamp}`),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Aktiva arbetsordrar' }),
  ).toBeVisible();
});

test('an unassigned booking on the chosen day leads to it in the calendar', async ({
  page,
}) => {
  await login(page);
  const day = addStockholmDays(stockholmDate(new Date()), 40);
  const name = `E2E Utan mekaniker ${String(Date.now())}`;
  const booking = bookingWithRelationsSchema.parse(
    await post(page, '/bookings', {
      startsAt: stockholmWallClockToUtc(`${day}T10:00`).toISOString(),
      endsAt: stockholmWallClockToUtc(`${day}T11:00`).toISOString(),
      customer: { mode: 'NEW', name, phone: '070-555 44 34' },
      vehicle: { mode: 'NONE' },
    }),
  );

  await page.goto(`/admin?vy=mina&date=${day}`);
  await expect(
    page.getByText('Du har inga bokningar den här dagen.'),
  ).toBeVisible();
  const queue = page.getByRole('region', { name: 'Bokningar utan mekaniker' });
  const row = queue.locator(`a[href$="#booking-${booking.id}"]`);
  // Repeated runs share the day, and the queue shows five of them.
  if ((await row.count()) === 0) {
    await queue.getByRole('link', { name: /Visa alla/ }).click();
    await expect(page).toHaveURL(new RegExp(`date=${day}`));
    return;
  }
  await row.click();
  await expect(page).toHaveURL(
    new RegExp(`vy=dag.*date=${day}|date=${day}.*vy=dag`),
  );
  // The address is completed without losing what it pointed at.
  await expect(page).toHaveURL(new RegExp(`#booking-${booking.id}$`));
  await expect(page.locator(`#booking-${booking.id}`)).toBeInViewport();
});

test('a waiting request opens from the start page, and closes for good', async ({
  page,
}) => {
  const request: BookingRequest = {
    id: '01900000-0000-7000-8000-00000000a001',
    status: 'PENDING',
    regNr: 'ABC12A',
    customerName: 'E2E Väntande Kund',
    phone: '070-555 44 35',
    email: null,
    requestedDate: null,
    requestedTimeOfDay: null,
    serviceTypeIds: [],
    message: null,
    submittedAt: '2026-09-01T08:00:00.000Z',
    handledByUserId: null,
    handledAt: null,
    rejectionReason: null,
    createdAt: '2026-09-01T08:00:00.000Z',
    updatedAt: '2026-09-01T08:00:00.000Z',
  };
  await login(page);
  await page.route(`**/api/booking-requests/${request.id}`, (route) =>
    route.fulfill({ json: request }),
  );

  await page.goto(
    `/admin/bokningar?vy=forfragningar&status=PENDING&requestId=${request.id}`,
  );
  const dialog = page.getByRole('dialog', { name: request.customerName });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Bekräfta' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/requestId/);
  await page.reload();
  await expect(page.getByLabel('Filtrera på status')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a request that no longer exists says so', async ({ page }) => {
  await login(page);
  await page.goto(
    '/admin/bokningar?vy=forfragningar&requestId=01900000-0000-7000-8000-00000000dead',
  );
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
});

test('links from before still open what they opened', async ({ page }) => {
  await login(page);
  const day = addStockholmDays(stockholmDate(new Date()), 3);

  await page.goto(`/admin/bokningar?date=${day}`);
  await expect(page.getByRole('tab', { name: 'Dag' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goto('/admin/bokningar?vy=vecka');
  await expect(page.getByRole('tab', { name: 'Vecka' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.goto('/admin/bokningar?vy=forfragningar&status=REJECTED');
  await expect(page.getByLabel('Filtrera på status')).toContainText('Avvisad');
  // The inbox's filter does not follow along into the calendar.
  await page.getByRole('tab', { name: 'Dag' }).click();
  await expect(page).not.toHaveURL(/status=/);

  await page.goto('/admin/arbetsordrar?status=AWAITING_PARTS');
  await expect(page.getByLabel('Filtrera på status')).toContainText(
    'Väntar på delar',
  );
  await page.goto(
    '/admin/arbetsordrar?bookingId=01900000-0000-7000-8000-00000000b001',
  );
  await expect(page.getByText('Kopplad till en bokning')).toBeVisible();

  // What cannot be understood is ignored.
  await page.goto('/admin?vy=okand&date=2026-13-45');
  await expect(
    page.getByRole('heading', { level: 1, name: /^Idag/ }),
  ).toBeVisible();
});

test('finds an order by its number with the keyboard alone', async ({
  page,
}) => {
  await login(page);
  const { workOrder, customer } = await createStartedOrder(
    page,
    `sök ${String(Date.now())}`,
  );
  const number = workOrder.number ?? 'saknas';

  await page.keyboard.press('/');
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  await input.fill(number.toLowerCase());
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Arbetsordrar' }),
  ).toBeVisible();
  const hit = dialog.getByRole('button', { name: new RegExp(number) }).first();
  await expect(hit).toContainText(customer.name);
  await expect(hit).toContainText('Pågår');

  await page.keyboard.press('ArrowDown');
  await expect(hit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(
    new RegExp(`/admin/arbetsordrar/${workOrder.id}$`),
  );

  // Remembered without its status, which may have changed since.
  await page.goto('/admin');
  await page.keyboard.press('/');
  const remembered = dialog.getByRole('button', { name: new RegExp(number) });
  await expect(remembered).toBeVisible();
  await expect(remembered).not.toContainText('Pågår');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a quote opens under its order, and Enter waits for the answer', async ({
  page,
}) => {
  const answer: SearchResponse = {
    query: 'OF-2026-0004',
    results: [
      {
        type: 'QUOTE',
        id: '01900000-0000-7000-8000-00000000f001',
        workOrderId: '01900000-0000-7000-8000-00000000f002',
        number: 'OF-2026-0004',
        revision: 2,
        status: 'SENT',
        registrationNumberDisplay: 'ABC 12A',
        customerName: 'Cecilia Karlsson',
      },
    ],
  };
  await login(page);
  await page.route('**/api/search?**', (route) =>
    route.fulfill({ json: answer }),
  );

  await page.keyboard.press('/');
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  await input.fill('OF-2026-0004');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/admin$/);

  const hit = page.getByRole('dialog').getByRole('button', {
    name: /OF-2026-0004 · version 2/,
  });
  await expect(hit).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(
    /arbetsordrar\/01900000-0000-7000-8000-00000000f002\/offerter\/01900000-0000-7000-8000-00000000f001$/,
  );
});

test('clearing or changing the search leaves nothing of the old one behind', async ({
  page,
}) => {
  await login(page);
  // `seg` is never answered, `fel` fails, and anything else finds nothing.
  await page.route('**/api/search?**', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    if (q === 'seg') {
      return;
    }
    if (q === 'fel') {
      await route.fulfill({ status: 500, body: '' });
      return;
    }
    const answer: SearchResponse = { query: q, results: [] };
    await route.fulfill({ json: answer });
  });

  await page.keyboard.press('/');
  const dialog = page.getByRole('dialog');
  const input = page.getByPlaceholder(SEARCH_PLACEHOLDER);
  const slowRequest = page.waitForRequest(/search\?q=seg/);
  await input.fill('seg');
  await slowRequest;
  await expect(dialog.getByText('Söker...')).toBeVisible();
  await input.fill('');
  await expect(
    dialog.getByText('Senaste träffar visas här när du har öppnat något.'),
  ).toBeVisible();

  await input.fill('fel');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await input.fill('seg');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByText('Söker...')).toBeVisible();
  await input.fill('annat');
  await expect(dialog.getByText('Inget matchar sökningen.')).toBeVisible();
});

test.describe('a shared device forgets the last person’s searches', () => {
  async function openSomething(page: Page): Promise<void> {
    await page.keyboard.press('/');
    await page.getByPlaceholder(SEARCH_PLACEHOLDER).fill('ABC 12A');
    await page.getByRole('dialog').getByText('ABC 12A').first().click();
    await expect(page).toHaveURL(/\/admin\/fordon\//);
    expect(await storedSearches(page)).toContain('ABC 12A');
  }

  test('on logout', async ({ page }) => {
    await login(page);
    await openSomething(page);
    await page.getByRole('button', { name: 'Logga ut' }).click();
    await expect(page).toHaveURL(/\/admin\/logga-in/);
    expect(await storedSearches(page)).toBeNull();
  });

  test('when the session has expired', async ({ page }) => {
    await login(page);
    await openSomething(page);
    await page.context().clearCookies();
    await page.goto('/admin');
    await expect(page.getByLabel('E-post')).toBeVisible();
    await expect.poll(() => storedSearches(page)).toBeNull();
  });

  test('when somebody else is signed in', async ({ page }) => {
    await login(page);
    const mechanic = await createMechanic(page);
    await openSomething(page);
    const left = await storedSearches(page);

    await page.context().clearCookies();
    await login(page, mechanic);
    // Put back what the sign-in page cleared: the list itself knows its owner.
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [RECENT_KEY, left ?? ''] as const,
    );
    await page.keyboard.press('/');
    await expect(
      page.getByText('Senaste träffar visas här när du har öppnat något.'),
    ).toBeVisible();
    expect(await storedSearches(page)).toBeNull();
  });
});
