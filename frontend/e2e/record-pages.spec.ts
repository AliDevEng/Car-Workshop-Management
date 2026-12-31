import { expect, test, type Locator, type Page } from '@playwright/test';
import { customerDetailSchema } from 'shared';
import { createMechanic, login } from './accounts';
import {
  breakWrites,
  createCustomer,
  createDraftOrder,
  createOrder,
  createVehicle,
  post,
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
