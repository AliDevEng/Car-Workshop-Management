import { expect, test, type Page } from '@playwright/test';
import {
  customerSchema,
  vehicleDetailSchema,
  vehicleSchema,
  workOrderDetailSchema,
} from 'shared';
import { login } from './accounts';
import { post, uniquePlate } from './orders';

/**
 * F13.8.3 — a booking or an order started from the records it is for. The
 * address says which ones, and the server says what they are.
 */

async function createCustomer(page: Page, name: string) {
  return customerSchema.parse(
    await post(page, '/customers', {
      type: 'PRIVATE',
      name: `${name} ${uniquePlate()}`,
      phone: '070-555 44 33',
    }),
  );
}

async function createVehicle(page: Page, customerId?: string) {
  return vehicleSchema.parse(
    await post(page, '/vehicles', {
      registrationNumber: uniquePlate(),
      make: 'Testmärke',
      model: 'Testmodell',
      ...(customerId === undefined ? {} : { customerId }),
    }),
  );
}

const orderForm = (page: Page) =>
  page.getByRole('dialog', { name: 'Ny arbetsorder' });
const bookingForm = (page: Page) =>
  page.getByRole('dialog', { name: 'Ny bokning' });

function orderAddress(records: Record<string, string>): string {
  return `/admin/arbetsordrar?${new URLSearchParams({ ny: '1', ...records }).toString()}`;
}
function bookingAddress(records: Record<string, string>): string {
  return `/admin/bokningar?${new URLSearchParams({ ny: '1', ...records }).toString()}`;
}

async function savedOrder(page: Page) {
  await expect(page).toHaveURL(/\/admin\/arbetsordrar\/[^?]+$/);
  const id = new URL(page.url()).pathname.split('/').at(-1) ?? '';
  const response = await page.request.get(`/api/work-orders/${id}`);
  return workOrderDetailSchema.parse(await response.json());
}

test('an order is started from a vehicle and its owner of today', async ({
  page,
}) => {
  await login(page);
  const owner = await createCustomer(page, 'E2E Ägare');
  const vehicle = await createVehicle(page, owner.id);
  await page.goto('/admin/fordon');
  await page.goto(orderAddress({ vehicleId: vehicle.id }));
  const form = orderForm(page);
  await expect(form.getByText(vehicle.registrationNumberDisplay)).toBeVisible();
  await expect(form.getByText(owner.name)).toBeVisible();

  // What is missing is named and gets the focus.
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  await expect(form.getByText('Skriv vad som ska göras.')).toBeVisible();
  await expect(form.getByLabel('Beskrivning')).toBeFocused();

  // Text that is not a reading is not saved as no reading.
  await form.getByLabel('Beskrivning').fill('E2E: från fordonet');
  await form.getByLabel(/Mätarställning in/).fill('12x');
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  await expect(form.getByLabel(/Mätarställning in/)).toBeFocused();
  await form.getByLabel(/Mätarställning in/).fill('1200');
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();

  const order = await savedOrder(page);
  expect(order.vehicle.id).toBe(vehicle.id);
  expect(order.customer.id).toBe(owner.id);
  expect(order.odometerKmIn).toBe(12_000);

  // Back does not show the form again, ready to create the same order twice.
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/fordon$/);
});

test('a vehicle without an owner asks who the order is for', async ({
  page,
}) => {
  await login(page);
  const payer = await createCustomer(page, 'E2E Betalare');
  const vehicle = await createVehicle(page);
  await page.goto(orderAddress({ vehicleId: vehicle.id }));
  const form = orderForm(page);
  await expect(form.getByText(/Fordonet saknar ägare/)).toBeVisible();
  await form.getByLabel('Beskrivning').fill('E2E: utan ägare');
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  await expect(
    form.getByText('Välj vilken kund arbetsordern gäller.', { exact: true }),
  ).toBeVisible();
  await expect(form.getByLabel('Sök kund')).toBeFocused();

  await form.getByLabel('Sök kund').fill(payer.name);
  await form.getByRole('button', { name: payer.name }).click();
  await expect(form.getByText(/gör den inte till ägare/)).toBeVisible();
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  expect((await savedOrder(page)).customer.id).toBe(payer.id);

  // The order did not quietly give the car away.
  const after = await page.request.get(`/api/vehicles/${vehicle.id}`);
  expect(vehicleDetailSchema.parse(await after.json()).customer).toBeNull();
});

test('the owner follows the vehicle, and a chosen customer does not', async ({
  page,
}) => {
  await login(page);
  const first = await createCustomer(page, 'E2E Första');
  const second = await createCustomer(page, 'E2E Andra');
  const firstCar = await createVehicle(page, first.id);
  const secondCar = await createVehicle(page, second.id);
  await page.goto(orderAddress({ vehicleId: firstCar.id }));
  const form = orderForm(page);
  await expect(form.getByText(first.name)).toBeVisible();

  async function changeCar(plate: string): Promise<void> {
    await form.getByRole('button', { name: 'Byt fordon' }).click();
    await form.getByLabel('Sök fordon').fill(plate);
    await form.getByRole('button', { name: plate }).click();
  }
  await changeCar(secondCar.registrationNumberDisplay);
  await expect(form.getByText(second.name)).toBeVisible();
  await expect(form.getByText(first.name)).toHaveCount(0);

  await form.getByRole('button', { name: 'Byt kund' }).click();
  await form.getByRole('button', { name: `Behåll ${second.name}` }).click();
  await form.getByRole('button', { name: 'Byt kund' }).click();
  await form.getByLabel('Sök kund').fill(first.name);
  await form.getByRole('button', { name: first.name }).click();
  await expect(form.getByText(/står på en annan kund/)).toBeVisible();
  await changeCar(firstCar.registrationNumberDisplay);
  await expect(form.getByText(first.name)).toBeVisible();
  await expect(form.getByText(/står på en annan kund/)).toHaveCount(0);
});

test('unknown records are named, and the form still works', async ({
  page,
}) => {
  await login(page);
  const owner = await createCustomer(page, 'E2E Finns');
  const vehicle = await createVehicle(page, owner.id);

  await page.goto(orderAddress({ vehicleId: 'finns-inte', customerId: 'nej' }));
  const order = orderForm(page);
  await expect(order.getByText(/Fordonet i länken finns inte/)).toBeVisible();
  await expect(order.getByText(/Kunden i länken finns inte/)).toBeVisible();
  await order.getByLabel('Sök fordon').fill(vehicle.registrationNumber);
  await order
    .getByRole('button', { name: vehicle.registrationNumberDisplay })
    .click();
  await expect(order.getByText(owner.name)).toBeVisible();

  await page.goto(
    bookingAddress({ vehicleId: 'finns-inte', customerId: 'nej' }),
  );
  const booking = bookingForm(page);
  await expect(booking.getByText(/Fordonet i länken finns inte/)).toBeVisible();
  await expect(booking.getByText(/Kunden i länken finns inte/)).toBeVisible();
  await expect(booking.getByLabel('Namn')).toBeVisible();
});

test('both forms say it when the customer is inactive or not the owner', async ({
  page,
}) => {
  await login(page);
  const owner = await createCustomer(page, 'E2E Ägaren');
  const inactive = await createCustomer(page, 'E2E Vilande');
  const vehicle = await createVehicle(page, owner.id);
  await post(page, `/customers/${inactive.id}/deactivate`, undefined);
  const records = { vehicleId: vehicle.id, customerId: inactive.id };

  for (const [address, form] of [
    [orderAddress(records), orderForm(page)],
    [bookingAddress(records), bookingForm(page)],
  ] as const) {
    await page.goto(address);
    await expect(form.getByText(inactive.name)).toBeVisible();
    await expect(form.getByText(/Kunden är inaktiverad/)).toBeVisible();
    await expect(form.getByText(/står på en annan kund/)).toBeVisible();
  }
});

test('an erased owner is never filled in', async ({ page }) => {
  await login(page);
  const erased = await createCustomer(page, 'E2E Raderas');
  const vehicle = await createVehicle(page, erased.id);
  await post(page, `/customers/${erased.id}/anonymise`, undefined);

  await page.goto(orderAddress({ vehicleId: vehicle.id }));
  await expect(
    orderForm(page)
      .getByText(/personuppgifter är raderade/)
      .first(),
  ).toBeVisible();
  await expect(orderForm(page).getByLabel('Sök kund')).toBeVisible();

  await page.goto(bookingAddress({ vehicleId: vehicle.id }));
  await expect(
    bookingForm(page).getByText(/personuppgifter är raderade/),
  ).toBeVisible();
  await expect(bookingForm(page).getByLabel('Namn')).toHaveValue('');
});

test('a booking from a vehicle has its owner chosen', async ({ page }) => {
  await login(page);
  const owner = await createCustomer(page, 'E2E Bokar');
  const vehicle = await createVehicle(page, owner.id);
  await page.goto(bookingAddress({ vehicleId: vehicle.id }));
  await expect(bookingForm(page).getByText(owner.name)).toBeVisible();

  const ownerless = await createVehicle(page);
  await page.goto(bookingAddress({ vehicleId: ownerless.id }));
  await expect(bookingForm(page).getByText(/blir ägare/)).toBeVisible();
  await expect(bookingForm(page).getByLabel('Namn')).toHaveValue('');
});

test('a refused order keeps what was written, and closing asks first', async ({
  page,
}) => {
  await login(page);
  const owner = await createCustomer(page, 'E2E Kvar');
  const vehicle = await createVehicle(page, owner.id);
  await page.goto('/admin/arbetsordrar?status=ALL');
  await page.getByRole('button', { name: 'Ny arbetsorder' }).click();
  const form = orderForm(page);
  await expect(form.getByLabel('Sök fordon')).toBeFocused();
  await form.getByLabel('Sök fordon').fill(vehicle.registrationNumber);
  await form
    .getByRole('button', { name: vehicle.registrationNumberDisplay })
    .click();
  await form.getByLabel('Beskrivning').fill('E2E: servern nere');
  await page.route('**/api/work-orders', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 503,
          json: { error: { code: 'UNAVAILABLE', message: 'Servern är nere.' } },
        })
      : route.fallback(),
  );
  await form.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  await expect(form.getByRole('alert')).toContainText('Inget är sparat');
  await expect(form.getByLabel('Beskrivning')).toHaveValue('E2E: servern nere');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Fortsätt redigera' }).click();
  await expect(form.getByLabel('Beskrivning')).toHaveValue('E2E: servern nere');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kasta ändringarna' }).click();
  await expect(form).toHaveCount(0);
  // The list is as it was, and the button that opened the form has the focus.
  await expect(page).toHaveURL(/\/admin\/arbetsordrar\?status=ALL$/);
  await expect(
    page.getByRole('button', { name: 'Ny arbetsorder' }),
  ).toBeFocused();
});
