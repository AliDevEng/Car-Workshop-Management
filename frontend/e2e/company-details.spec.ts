import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import {
  CSRF_COOKIE_NAME,
  CSRF_TOKEN_HEADER,
  settingsResponseSchema,
  type SettingsResponse,
} from 'shared';
import { createMechanic } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';

/**
 * F11.1 — company details and special days: saved once in the admin panel,
 * shown on the public website. The original values are put back afterwards.
 */

const ADMIN = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD };
async function login(
  page: Page,
  credentials: { readonly email: string; readonly password: string },
): Promise<void> {
  await page.goto('/admin/logga-in?returnTo=%2Fadmin%2Finstallningar');
  await page.getByLabel('E-post').fill(credentials.email);
  await page.getByLabel('Lösenord', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(/\/admin\/installningar/);
}

async function readSettings(api: APIRequestContext): Promise<SettingsResponse> {
  const response = await api.get('/api/settings');
  expect(response.status()).toBe(200);
  return settingsResponseSchema.parse(await response.json());
}

async function csrf(api: APIRequestContext): Promise<Record<string, string>> {
  const { cookies } = await api.storageState();
  const token = cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME);
  return { [CSRF_TOKEN_HEADER]: token?.value ?? '' };
}

async function writeSettings(
  api: APIRequestContext,
  { workshop, openingHours, specialDays }: SettingsResponse,
): Promise<void> {
  const response = await api.patch('/api/settings', {
    headers: await csrf(api),
    data: { workshop, openingHours, specialDays },
  });
  expect(response.status()).toBe(200);
}

/**
 * `original` is the settings before the test, put back after it. A fixture with
 * its own session and time limit, so that they are put back also when the test
 * fails or runs out of time, and when the API asks for a minute's pause (429).
 */
const test = base.extend<{ original: SettingsResponse }>({
  original: [
    async ({ playwright, baseURL }, use) => {
      const api = await playwright.request.newContext({
        ...(baseURL === undefined ? {} : { baseURL }),
        ignoreHTTPSErrors: true,
      });
      await api.get('/api/auth/csrf');
      const login = await api.post('/api/auth/login', {
        headers: await csrf(api),
        data: ADMIN,
      });
      expect(login.status()).toBe(200);
      const original = await readSettings(api);

      await use(original);

      await expect(async () => {
        await writeSettings(api, original);
        const { workshop, openingHours, specialDays } = await readSettings(api);
        expect({ workshop, openingHours, specialDays }).toEqual({
          workshop: original.workshop,
          openingHours: original.openingHours,
          specialDays: original.specialDays,
        });
      }).toPass({ intervals: [500, 2_000, 10_000], timeout: 90_000 });
      await api.dispose();
    },
    { timeout: 120_000 },
  ],
});

test('saved company details and special days reach the website', async ({
  page,
  original,
}) => {
  await login(page, ADMIN);
  const name = `E2E ${original.workshop.name}`;

  const form = page.getByRole('region', { name: 'Företagsuppgifter' });
  await form.getByLabel('Företagsnamn').fill(name);
  await form.getByLabel('Telefon', { exact: true }).fill('070-111 22 33');
  await form.getByLabel('Gatuadress').fill('Provgatan 42');

  const monday = form.getByRole('group', { name: 'Måndag' });
  const closed = monday.getByRole('checkbox');
  await closed.setChecked(true);
  await closed.setChecked(false);

  await form.getByRole('button', { name: 'Lägg till specialdag' }).click();
  const day = form.getByRole('group', { name: 'Specialdag 1' });
  await day.getByRole('button', { name: 'Datum' }).click();
  await page.getByRole('button', { name: 'Nästa månad' }).click();
  await page
    .getByRole('gridcell', { name: /\b15\b/ })
    .first()
    .click();
  await day.getByLabel('Namn').fill('E2E inventering');
  await day.getByRole('checkbox').setChecked(false);

  await form.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(
    page.getByText('Företagsuppgifterna har sparats.'),
  ).toBeVisible();

  await page.goto('/kontakt');
  const main = page.getByRole('main');
  await expect(main.getByText('070-111 22 33').first()).toBeVisible();
  await expect(main.getByText('Provgatan 42')).toBeVisible();
  await expect(main.getByText('E2E inventering')).toBeVisible();
  await expect(main.getByText('10:00–13:00').first()).toBeVisible();
  const footer = page.getByRole('contentinfo');
  await expect(footer).toContainText(name);
  await expect(footer).toContainText('E2E inventering');
  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .first()
    .textContent();
  expect(jsonLd).toContain(name);
  expect(jsonLd).toContain('specialOpeningHoursSpecification');
  expect(jsonLd).toContain('validFrom');
  await expect(page).toHaveTitle(new RegExp(name));

  // Removed again in the panel, it disappears from the website.
  await page.goto('/admin/installningar');
  await page.getByRole('button', { name: 'Ta bort specialdag 1' }).click();
  await page.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(
    page.getByText('Företagsuppgifterna har sparats.'),
  ).toBeVisible();
  await page.goto('/kontakt');
  await expect(page.getByText('E2E inventering')).toHaveCount(0);
});

test('the form refuses bad input, warns and never overwrites', async ({
  page,
  original,
}) => {
  await login(page, ADMIN);
  const form = page.getByRole('region', { name: 'Företagsuppgifter' });
  const email = form.getByLabel('E-post');
  const save = form.getByRole('button', { name: 'Spara ändringar' });
  await expect(email).not.toBeEmpty();
  await expect(save).toBeDisabled();

  await email.fill('inte-en-adress');
  await save.click();
  await expect(form.getByText('Ange en giltig e-postadress.')).toBeVisible();

  // Leaving with unsaved edits asks first; answering no stays.
  const question = page.waitForEvent('dialog').then(async (dialog) => {
    expect(dialog.message()).toContain('inte är sparade');
    await dialog.dismiss();
  });
  await page.getByRole('link', { name: 'Kunder' }).first().click();
  await question;
  await expect(page).toHaveURL(/\/admin\/installningar/);
  await expect(email).toHaveValue('inte-en-adress');

  // Someone else saves the same group while this form is open. Unchanged
  // values are enough to move its version.
  await writeSettings(page.request, original);
  await email.fill('krock@mrautomotive.se');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('någon annan');
  await form.getByRole('button', { name: 'Ladda om' }).click();
  await expect(email).toHaveValue(original.workshop.email);
  await expect(save).toBeDisabled();
});

test('a mechanic is not shown the company details', async ({ page }) => {
  await login(page, ADMIN);
  const mechanic = await createMechanic(page);
  await page.context().clearCookies();
  await login(page, mechanic);

  await expect(
    page.getByRole('heading', { name: 'Inställningar' }),
  ).toBeVisible();
  await expect(
    page.getByRole('tab', { name: 'Företagsuppgifter' }),
  ).toHaveCount(0);
});

/** The company form with one unsaved change in it, reached through a link. */
async function editUnsaved(page: Page) {
  await login(page, ADMIN);
  await page.getByRole('link', { name: 'Kunder' }).first().click();
  await expect(page).toHaveURL(/\/admin\/kunder$/);
  await page.getByRole('link', { name: 'Inställningar' }).first().click();
  await expect(page).toHaveURL(/\/admin\/installningar/);
  const address = page
    .getByRole('region', { name: 'Företagsuppgifter' })
    .getByLabel('Gatuadress');
  await expect(address).not.toBeEmpty();
  await address.fill('Osparad gata 1');
  return address;
}

test('every way out of an unsaved form asks first', async ({ page }) => {
  const questions: string[] = [];
  let answer: 'accept' | 'dismiss' = 'dismiss';
  page.on('dialog', (dialog) => {
    questions.push(dialog.type());
    void (answer === 'accept' ? dialog.accept() : dialog.dismiss());
  });
  const address = await editUnsaved(page);
  const stays = async (asked: string[]) => {
    await expect.poll(() => questions).toEqual(asked);
    await expect(page).toHaveURL(/\/admin\/installningar/);
    await expect(address).toHaveValue('Osparad gata 1');
    questions.length = 0;
  };
  const search = async () => {
    await page
      .getByRole('button', { name: 'Sök kund, fordon eller order' })
      .click();
    await page
      .getByPlaceholder('Sök på namn, telefon, regnr eller nummer')
      .fill('ABC');
    await page.getByRole('dialog').getByText('ABC 12A').click();
  };

  await page.getByRole('link', { name: 'Kunder' }).first().click();
  await stays(['confirm']);

  await search();
  await stays(['confirm']);

  await page.evaluate(() => {
    window.history.back();
  });
  await stays(['confirm']);
  // Still the same place in the history, so a second try asks again.
  await page.evaluate(() => {
    window.history.back();
  });
  await stays(['confirm']);

  await page.evaluate(() => {
    window.location.reload();
  });
  await stays(['beforeunload']);

  // Neither of these leaves the page.
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    page
      .getByRole('link', { name: 'Kunder' })
      .first()
      .click({ modifiers: ['ControlOrMeta'] }),
  ]);
  await tab.close();
  await page.getByRole('link', { name: 'Inställningar' }).first().click();
  await stays([]);

  answer = 'accept';
  await page.evaluate(() => {
    window.history.back();
  });
  await expect(page).toHaveURL(/\/admin\/kunder$/);
  expect(questions).toEqual(['confirm']);
});

test('the search leaves an unsaved form when told to', async ({ page }) => {
  await editUnsaved(page);
  page.on('dialog', (dialog) => {
    void dialog.accept();
  });
  await page
    .getByRole('button', { name: 'Sök kund, fordon eller order' })
    .click();
  await page
    .getByPlaceholder('Sök på namn, telefon, regnr eller nummer')
    .fill('ABC');
  await page.getByRole('dialog').getByText('ABC 12A').click();
  await expect(page).toHaveURL(/\/admin\/fordon\//);
});

test('a change of only a space is nothing to save', async ({ page }) => {
  await login(page, ADMIN);
  const form = page.getByRole('region', { name: 'Företagsuppgifter' });
  const city = form.getByLabel('Ort');
  const save = form.getByRole('button', { name: 'Spara ändringar' });
  await expect(city).not.toBeEmpty();
  const before = await city.inputValue();
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') writes.push(request.url());
  });

  await city.fill(`${before} `);
  await expect(save).toBeEnabled();
  await save.click();

  await expect(save).toBeDisabled();
  await expect(city).toHaveValue(before);
  expect(writes).toEqual([]);

  // Nothing is unsaved any more, so nothing asks.
  await page.getByRole('link', { name: 'Kunder' }).first().click();
  await expect(page).toHaveURL(/\/admin\/kunder$/);
});

test('an empty address and a missing date are explained in Swedish', async ({
  page,
}) => {
  await login(page, ADMIN);
  const form = page.getByRole('region', { name: 'Företagsuppgifter' });
  await expect(form.getByLabel('Gatuadress')).not.toBeEmpty();
  await form.getByLabel('Gatuadress').fill('');
  await form.getByLabel('Ort').fill('');
  await form.getByLabel('Telefon', { exact: true }).fill('');
  await form.getByRole('button', { name: 'Lägg till specialdag' }).click();
  await form.getByRole('button', { name: 'Spara ändringar' }).click();

  for (const message of [
    'Gatuadressen får inte vara tom.',
    'Orten får inte vara tom.',
    'Telefonnumret får inte vara tomt.',
    'Ange ett datum.',
    'Namnet får inte vara tomt.',
  ]) {
    await expect(form.getByText(message, { exact: true })).toBeVisible();
  }
  await expect(form.getByText(/Too small|Invalid|expected/)).toHaveCount(0);
});

/** The parts of the special-days list, once the form has loaded. */
async function openSpecialDays(page: Page) {
  await login(page, ADMIN);
  const form = page.getByRole('region', { name: 'Företagsuppgifter' });
  await expect(form.getByLabel('Gatuadress')).not.toBeEmpty();
  const row = (number: number) =>
    form.getByRole('group', { name: `Specialdag ${String(number)}` });
  await expect(row(1)).toHaveCount(0);
  return {
    form,
    row,
    add: form.getByRole('button', { name: 'Lägg till specialdag' }),
    date: (number: number) =>
      row(number).getByRole('button', { name: 'Datum' }),
    remove: (number: number) =>
      form.getByRole('button', {
        name: `Ta bort specialdag ${String(number)}`,
      }),
  };
}

test('a double date is marked on its row until it is corrected', async ({
  page,
}) => {
  const { form, row, add, date, remove } = await openSpecialDays(page);
  const message = form.getByText('Samma datum finns redan i listan.');
  const save = form.getByRole('button', { name: 'Spara ändringar' });
  const pick = async (number: number, day: RegExp) => {
    // The calendar opens on the month of the date already chosen.
    const isNew = (await date(number).innerText()).includes('Välj datum');
    await date(number).click();
    if (isNew) {
      await page.getByRole('button', { name: 'Nästa månad' }).click();
    }
    await page.getByRole('gridcell', { name: day }).first().click();
  };
  for (const number of [1, 2, 3]) {
    await add.click();
    await pick(number, number === 3 ? /\b17\b/ : /\b15\b/);
    await row(number)
      .getByLabel('Namn')
      .fill(`Dag ${String(number)}`);
  }

  await save.click();
  await expect(
    row(2).getByText('Samma datum finns redan i listan.'),
  ).toBeVisible();
  await expect(message).toHaveCount(1);
  await pick(2, /\b16\b/);
  await expect(message).toHaveCount(0);

  // Correcting or removing the *other* day clears it as well.
  await pick(2, /\b15\b/);
  await expect(message).toHaveCount(1);
  await pick(1, /\b16\b/);
  await expect(message).toHaveCount(0);
  await pick(1, /\b15\b/);
  await expect(message).toHaveCount(1);
  await remove(1).click();
  await expect(message).toHaveCount(0);
});

test('adding and removing special days keeps the keyboard in place', async ({
  page,
}) => {
  const { row, add, date, remove } = await openSpecialDays(page);

  for (const number of [1, 2, 3]) {
    await add.focus();
    await page.keyboard.press('Enter');
    await expect(date(number)).toBeFocused();
    await row(number)
      .getByLabel('Namn')
      .fill(`Dag ${String(number)}`);
  }

  // The middle one, then the last, then the only one.
  await remove(2).focus();
  await page.keyboard.press('Enter');
  await expect(row(2).getByLabel('Namn')).toHaveValue('Dag 3');
  await expect(remove(2)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remove(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(add).toBeFocused();
});
