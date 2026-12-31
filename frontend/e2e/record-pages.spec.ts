import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  customerDetailSchema,
  vehicleDetailSchema,
  vehicleSchema,
} from 'shared';
import { createMechanic, login } from './accounts';
import {
  breakWrites,
  createCustomer,
  createDraftOrder,
  createOrder,
  createVehicle,
  post,
  uniquePlate,
} from './orders';

/** F13.8 — the pages about one customer and one vehicle. */

const saved = (page: Page) => page.getByText('Alla ändringar sparade');
const overview = (page: Page) => page.getByRole('region', { name: 'Översikt' });

async function type(field: Locator, text: string): Promise<void> {
  await field.fill(text);
  await field.blur();
}

/** Nothing on the page is wider than the page. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  expect(
    await page
      .getByRole('main')
      .evaluate((main) => main.scrollWidth - main.clientWidth),
  ).toBeLessThanOrEqual(0);
}

test.describe('a customer', () => {
  test('a booking and an order start with the customer chosen', async ({
    page,
  }) => {
    await login(page);
    const customer = await createCustomer(page, 'E2E Startkund');
    await page.goto(`/admin/kunder/${customer.id}`);
    await page.getByRole('link', { name: 'Ny bokning' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Ny bokning' }).getByText(customer.name),
    ).toBeVisible();

    await page.goto(`/admin/kunder/${customer.id}`);
    await page.getByRole('link', { name: 'Ny arbetsorder' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Ny arbetsorder' })
        .getByText(customer.name),
    ).toBeVisible();
  });

  test('how to reach them and their cars come before the form', async ({
    page,
  }) => {
    await login(page);
    const customer = await createCustomer(page, 'E2E Ordning');
    const vehicle = await createVehicle(page, customer.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/admin/kunder/${customer.id}`);

    const phone = overview(page).getByRole('link', { name: customer.phone });
    await expect(phone).toBeInViewport();
    expect((await phone.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    const car = page.getByRole('link', {
      name: vehicle.registrationNumberDisplay,
    });
    const top = async (target: Locator) => (await target.boundingBox())?.y ?? 0;
    expect(await top(phone)).toBeLessThan(await top(car));
    expect(await top(car)).toBeLessThan(await top(page.getByLabel('Namn')));
    await expectNoSidewaysScroll(page);
  });

  test('deactivating is asked about, and is not erasure', async ({ page }) => {
    await login(page);
    const customer = await createCustomer(page, 'E2E Vilande');
    await page.goto(`/admin/kunder/${customer.id}`);
    const menu = page.getByRole('button', { name: 'Fler åtgärder' });
    const question = page.getByRole('dialog', { name: 'Inaktivera kund' });

    // With the keyboard, and back to where it was opened from.
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('button', { name: 'Inaktivera kund' }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(question).toContainText('Inga personuppgifter raderas');
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();

    await menu.click();
    await page.getByRole('button', { name: 'Inaktivera kund' }).click();
    await question.getByRole('button', { name: 'Inaktivera kund' }).click();
    await expect(page.getByText('Inaktiv', { exact: true })).toBeVisible();
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeFocused();
    await expect(page.getByRole('link', { name: 'Ny bokning' })).toHaveCount(0);
    await expect(page.getByLabel('Telefon')).toHaveValue(customer.phone);

    await page.getByRole('button', { name: 'Återaktivera kund' }).click();
    await expect(page.getByRole('link', { name: 'Ny bokning' })).toBeVisible();
    await expect(heading).toBeFocused();
  });

  test('an erased customer starts nothing', async ({ page }) => {
    await login(page);
    const customer = await createCustomer(page, 'E2E Raderad');
    await post(page, `/customers/${customer.id}/anonymise`, {});
    await page.goto(`/admin/kunder/${customer.id}`);
    await expect(
      page.getByText(/Kundens personuppgifter är raderade/),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ny bokning' })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Ny arbetsorder' }),
    ).toHaveCount(0);
  });

  test('every optional field can be emptied and stays empty', async ({
    page,
  }) => {
    await login(page);
    const customer = customerDetailSchema.omit({ vehicles: true }).parse(
      await post(page, '/customers', {
        type: 'COMPANY',
        name: 'E2E Tömma AB',
        phone: '08-11 22 33',
        orgNumber: '556016-0680',
        email: 'tom@example.se',
        address: 'Verkstadsgatan 1',
        notes: 'Ring före tio',
      }),
    );
    await page.goto(`/admin/kunder/${customer.id}`);
    const labels = [
      'Organisationsnummer',
      'E-post',
      'Adress',
      'Interna anteckningar',
    ];
    for (const label of labels) {
      const field = page.getByLabel(label);
      await expect(field).not.toHaveValue('');
      await type(field, '');
    }
    await expect(saved(page)).toBeVisible();
    await expect(overview(page).getByText('Ingen e-post')).toBeVisible();

    await page.reload();
    for (const label of labels) {
      await expect(page.getByLabel(label)).toHaveValue('');
    }
    const answer = await page.request.get(`/api/customers/${customer.id}`);
    expect(customerDetailSchema.parse(await answer.json())).toMatchObject({
      orgNumber: null,
      email: null,
      address: null,
      notes: null,
    });

    // The two that are required keep what they had.
    for (const label of ['Namn', 'Telefon']) {
      await type(page.getByLabel(label), '');
      await expect(page.getByText(`Inte sparat: ${label}`)).toBeVisible();
      await type(
        page.getByLabel(label),
        label === 'Namn' ? customer.name : customer.phone,
      );
      await expect(saved(page)).toBeVisible();
    }
  });

  test('what could not be saved stays, is said and can be sent again', async ({
    page,
  }) => {
    await login(page);
    const customer = await createCustomer(page, 'E2E Avbrott');
    await page.goto(`/admin/kunder/${customer.id}`);
    const repair = await breakWrites(page, /\/api\/customers\//);
    const address = page.getByLabel('Adress');
    await type(address, 'Storgatan 5');
    await expect(page.getByText('Inte sparat: Adress')).toBeVisible();
    await expect(page.getByText('Servern är nere.')).toBeVisible();
    await expect(address).toHaveValue('Storgatan 5');
    await page.getByLabel('Typ').click();
    await page.getByRole('option', { name: 'Företag' }).click();
    await expect(page.getByText('2 ändringar är inte sparade')).toBeVisible();

    // Leaving asks first.
    let question = '';
    page.once('dialog', (asked) => {
      question = asked.message();
      void asked.dismiss();
    });
    await page.getByRole('link', { name: 'Ny bokning' }).click();
    await expect.poll(() => question).toContain('inte är sparade');
    await expect(address).toHaveValue('Storgatan 5');

    await repair();
    await page.getByRole('button', { name: 'Försök igen' }).click();
    await expect(saved(page)).toBeVisible();
    await page.reload();
    await expect(address).toHaveValue('Storgatan 5');
    await expect(page.getByLabel('Typ')).toHaveText('Företag');
  });

  test('a mechanic can start a job and reach every one before it', async ({
    page,
  }) => {
    await login(page);
    const { customer, vehicle } = await createDraftOrder(page, 'Jobb 0');
    for (let number = 1; number <= 11; number += 1) {
      await createOrder(page, {
        customerId: customer.id,
        vehicleId: vehicle.id,
        description: `Jobb ${String(number)}`,
      });
    }
    const mechanic = await createMechanic(page);
    await page.context().clearCookies();
    await login(page, mechanic);
    await page.goto(`/admin/kunder/${customer.id}`);
    await expect(
      page.getByRole('link', { name: 'Ny arbetsorder' }),
    ).toBeVisible();

    const jobs = page.getByRole('region', {
      name: 'Jobb som fakturerats kunden',
    });
    await expect(jobs.getByText('Jobb 11', { exact: true })).toBeVisible();
    await expect(jobs.getByText('Jobb 0', { exact: true })).toHaveCount(0);
    await jobs.getByRole('button', { name: 'Visa äldre jobb' }).click();
    await expect(jobs.getByText('Jobb 0', { exact: true })).toBeVisible();
    await expect(
      jobs.getByRole('button', { name: 'Visa äldre jobb' }),
    ).toHaveCount(0);

    await jobs.getByRole('link', { name: /^Dokument för .*Jobb 0$/ }).click();
    await expect(page.getByRole('tab', { name: 'Dokument' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

test.describe('a vehicle', () => {
  const orderForm = (page: Page) =>
    page.getByRole('dialog', { name: 'Ny arbetsorder' });

  test('an order and a booking start with the car and its owner', async ({
    page,
  }) => {
    await login(page);
    const owner = await createCustomer(page, 'E2E Startägare');
    const vehicle = await createVehicle(page, owner.id);
    await page.goto(`/admin/fordon/${vehicle.id}`);
    await expect(overview(page)).toContainText('Testmärke Testmodell');
    await expect(
      overview(page).getByRole('link', { name: owner.phone }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Ny arbetsorder' }).click();
    const form = orderForm(page);
    await expect(
      form.getByText(vehicle.registrationNumberDisplay),
    ).toBeVisible();
    await expect(form.getByText(owner.name)).toBeVisible();

    await page.goto(`/admin/fordon/${vehicle.id}`);
    await page.getByRole('link', { name: 'Ny bokning' }).click();
    const booking = page.getByRole('dialog', { name: 'Ny bokning' });
    await expect(
      booking.getByText(vehicle.registrationNumberDisplay),
    ).toBeVisible();
    await expect(booking.getByText(owner.name)).toBeVisible();
  });

  test('what is asked for first is in sight on a phone', async ({ page }) => {
    await login(page);
    const owner = await createCustomer(page, 'E2E Telefonvy');
    const vehicle = await createVehicle(page, owner.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/admin/fordon/${vehicle.id}`);
    for (const label of [
      'Märke och modell',
      'Ägare',
      'Senaste mätarställning',
      'Nästa besiktning',
    ]) {
      await expect(
        overview(page).getByText(label, { exact: true }),
      ).toBeInViewport();
    }
    await expectNoSidewaysScroll(page);
  });

  test('every optional field can be emptied and stays empty', async ({
    page,
  }) => {
    await login(page);
    const vehicle = vehicleSchema.parse(
      await post(page, '/vehicles', {
        registrationNumber: uniquePlate(),
        make: 'Volvo',
        model: 'V70',
        variant: 'R-Design',
        modelYear: 2014,
        vin: 'YV1AAAAA1A1234567',
        engineCode: 'B4204T',
        fuelType: 'Bensin',
        firstRegistrationDate: '2014-05-01',
        lastInspectionDate: '2026-05-01',
        nextInspectionDueDate: '2027-07-01',
      }),
    );
    await page.goto(`/admin/fordon/${vehicle.id}`);
    const texts = [
      'Variant',
      'Modellår',
      'Chassinummer (VIN)',
      'Motorkod',
      'Bränsle',
    ];
    const dates = [
      'Första registrering',
      'Senast besiktigad',
      'Nästa besiktning senast',
    ];
    for (const label of texts) {
      await expect(page.getByLabel(label)).not.toHaveValue('');
      await type(page.getByLabel(label), '');
    }
    for (const label of dates) {
      await page
        .getByRole('group')
        .filter({ has: page.getByLabel(label) })
        .getByRole('button', { name: 'Rensa datum' })
        .click();
      // The button that was pressed is gone.
      await expect(page.getByLabel(label)).toBeFocused();
    }
    await expect(saved(page)).toBeVisible();
    await expect(overview(page).getByText('Ingen uppgift')).toBeVisible();

    await page.reload();
    for (const label of texts) {
      await expect(page.getByLabel(label)).toHaveValue('');
    }
    await expect(page.getByRole('button', { name: 'Rensa datum' })).toHaveCount(
      0,
    );
    const answer = await page.request.get(`/api/vehicles/${vehicle.id}`);
    expect(vehicleDetailSchema.parse(await answer.json())).toMatchObject({
      make: 'Volvo',
      variant: null,
      modelYear: null,
      vin: null,
      engineCode: null,
      fuelType: null,
      firstRegistrationDate: null,
      lastInspectionDate: null,
      nextInspectionDueDate: null,
    });
  });

  test('a year that cannot be read is corrected, never cleared', async ({
    page,
  }) => {
    await login(page);
    const vehicle = await createVehicle(page);
    await page.goto(`/admin/fordon/${vehicle.id}`);
    const year = page.getByLabel('Modellår');
    await type(year, '2014');
    await expect(saved(page)).toBeVisible();
    let writes = 0;
    page.on('request', (request) => {
      writes += request.method() === 'PATCH' ? 1 : 0;
    });
    await year.click();
    await year.press('Control+A');
    await page.keyboard.type('2e');
    await year.blur();
    await expect(page.getByText('Inte sparat: Modellår')).toBeVisible();
    await expect(year).toHaveValue('2e');
    expect(writes).toBe(0);
  });

  test('what could not be saved stays, is said and can be sent again', async ({
    page,
  }) => {
    await login(page);
    const vehicle = await createVehicle(page);
    await page.goto(`/admin/fordon/${vehicle.id}`);
    const repair = await breakWrites(page, /\/api\/vehicles\//);
    const engine = page.getByLabel('Motorkod');
    await type(engine, 'B4204T');
    await expect(page.getByText('Inte sparat: Motorkod')).toBeVisible();
    await expect(engine).toHaveValue('B4204T');
    await repair();
    await page.getByRole('button', { name: 'Försök igen' }).click();
    await expect(saved(page)).toBeVisible();
    await page.reload();
    await expect(engine).toHaveValue('B4204T');
  });

  test('a new owner leaves the history on the car and the job with who paid', async ({
    page,
  }) => {
    await login(page);
    const { customer: seller, vehicle } = await createDraftOrder(
      page,
      'Bromsar före försäljningen',
    );
    const buyer = await createCustomer(page, 'E2E Köpare');
    await page.goto(`/admin/fordon/${vehicle.id}`);
    const history = page.getByRole('region', { name: 'Arbetsorderhistorik' });
    const job = 'Bromsar före försäljningen';
    await expect(history.getByText(job)).toBeVisible();

    const menu = page.getByRole('button', { name: 'Fler åtgärder' });
    await menu.click();
    await page.getByRole('button', { name: 'Byt ägare' }).click();
    const dialog = page.getByRole('dialog', { name: 'Byt ägare' });
    await dialog.getByLabel('Sök kund').fill(buyer.name);
    await dialog.getByRole('button', { name: buyer.name }).click();
    await expect(dialog).toHaveCount(0);
    await expect(menu).toBeFocused();
    await expect(
      overview(page).getByRole('link', { name: buyer.name }),
    ).toBeVisible();
    await expect(history.getByText(job)).toBeVisible();

    // The next order is for the buyer.
    await page.getByRole('link', { name: 'Ny arbetsorder' }).click();
    await expect(orderForm(page).getByText(buyer.name)).toBeVisible();

    const billed = page.getByRole('region', {
      name: 'Jobb som fakturerats kunden',
    });
    const car = page.getByRole('link', {
      name: vehicle.registrationNumberDisplay,
    });
    await page.goto(`/admin/kunder/${buyer.id}`);
    await expect(car).toBeVisible();
    await expect(
      billed.getByText('Inga jobb har fakturerats kunden än.'),
    ).toBeVisible();
    await page.goto(`/admin/kunder/${seller.id}`);
    await expect(billed.getByText(job)).toBeVisible();
    await expect(car).toHaveCount(0);
  });

  test('a car without an owner is given one, and shows a new name', async ({
    page,
  }) => {
    await login(page);
    const owner = await createCustomer(page, 'E2E Första ägaren');
    const vehicle = await createVehicle(page);
    await page.goto(`/admin/fordon/${vehicle.id}`);
    await overview(page).getByRole('button', { name: 'Koppla ägare' }).click();
    const dialog = page.getByRole('dialog', { name: 'Koppla ägare' });
    await dialog.getByLabel('Sök kund').fill(owner.name);
    await dialog.getByRole('button', { name: owner.name }).click();
    const link = overview(page).getByRole('link', { name: owner.name });
    await expect(link).toBeVisible();
    // The button that was pressed is gone.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

    await link.click();
    const name = `${owner.name} Ny`;
    await type(page.getByLabel('Namn'), name);
    await expect(saved(page)).toBeVisible();
    await page
      .getByRole('link', { name: vehicle.registrationNumberDisplay })
      .click();
    await expect(
      overview(page).getByRole('link', { name, exact: true }),
    ).toBeVisible();
  });
});
