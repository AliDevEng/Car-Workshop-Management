import { expect, test, type Page } from '@playwright/test';
import { settingsResponseSchema, type SettingsResponse } from 'shared';
import { createMechanic, csrfHeaders } from './accounts';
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

async function readSettings(page: Page): Promise<SettingsResponse> {
  const response = await page.request.get('/api/settings');
  return settingsResponseSchema.parse(await response.json());
}

async function restore(page: Page, original: SettingsResponse): Promise<void> {
  const response = await page.request.patch('/api/settings', {
    headers: await csrfHeaders(page),
    data: {
      workshop: original.workshop,
      openingHours: original.openingHours,
      specialDays: original.specialDays,
    },
  });
  expect(response.ok()).toBe(true);
}

test('saved company details and special days reach the website', async ({
  page,
}) => {
  await login(page, ADMIN);
  const original = await readSettings(page);
  // A prefix, so tests running beside this one still find the name.
  const name = `E2E ${original.workshop.name}`;

  try {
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
  } finally {
    await restore(page, original);
  }
});

test('the form refuses bad input, warns and never overwrites', async ({
  page,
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
  const current = await readSettings(page);
  await restore(page, current);
  await email.fill('krock@mrautomotive.se');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('någon annan');
  await form.getByRole('button', { name: 'Ladda om' }).click();
  await expect(email).toHaveValue(current.workshop.email);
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
