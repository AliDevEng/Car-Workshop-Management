import { expect, test, type Page } from '@playwright/test';
import { createMechanic } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';

/**
 * F11.2 — staff accounts under Inställningar: an admin creates an account,
 * the new person signs in with it, and the admin deactivates it again.
 */

const ADMIN = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD };
test.describe.configure({ mode: 'serial' });

async function login(
  page: Page,
  credentials: { readonly email: string; readonly password: string },
): Promise<void> {
  await page.goto(
    '/admin/logga-in?returnTo=%2Fadmin%2Finstallningar%3Fflik%3Dpersonal',
  );
  await page.getByLabel('E-post').fill(credentials.email);
  await page.getByLabel('Lösenord', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(/\/admin\/installningar(\?flik=personal)?$/);
}

test('an admin creates an account that can sign in, then deactivates it', async ({
  page,
}) => {
  const stamp = Date.now().toString();
  const account = {
    name: `E2E Personal ${stamp}`,
    // Typed with capitals: the form stores the address lower-cased, which
    // is what the login below then sends.
    typedEmail: `E2E.Personal.${stamp}@MrAutomotive.se`,
    email: `e2e.personal.${stamp}@mrautomotive.se`,
    password: `e2e-losenord-${stamp}`,
  };

  await login(page, ADMIN);
  const staff = page.getByRole('region', { name: 'Personal' });

  await staff.getByRole('button', { name: 'Nytt konto' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nytt konto' });
  await dialog.getByLabel('Namn').fill(account.name);
  await dialog.getByLabel('E-post').fill(account.typedEmail);
  // A prefix match: the label also carries the screen-reader-only
  // "(obligatoriskt)", and "Upprepa lösenordet" must not match.
  await dialog.getByLabel(/^Lösenord/).fill(account.password);
  await dialog.getByLabel('Upprepa lösenordet').fill('fel-losenord-123');
  await dialog.getByRole('button', { name: 'Skapa konto' }).click();
  await expect(
    dialog.getByText('Lösenorden stämmer inte överens.'),
  ).toBeVisible();

  await dialog.getByLabel('Upprepa lösenordet').fill(account.password);
  await dialog.getByRole('button', { name: 'Skapa konto' }).click();
  await expect(dialog).toBeHidden();

  const row = staff.getByRole('listitem').filter({ hasText: account.name });
  await expect(row).toContainText(account.email);
  await expect(row).toContainText('Administratör');
  await expect(row).toContainText('Aktiv');

  // Switching accounts by dropping the cookies rather than through
  // `Logga ut`: logout has its own test in admin-auth.spec.ts, and this one is
  // about the account itself.
  await page.context().clearCookies();
  await login(page, { email: account.email, password: account.password });
  await expect(page.getByRole('region', { name: 'Personal' })).toBeVisible();

  await page.context().clearCookies();
  await login(page, ADMIN);

  const createdRow = page
    .getByRole('region', { name: 'Personal' })
    .getByRole('listitem')
    .filter({ hasText: account.name });
  await createdRow.getByRole('button', { name: 'Inaktivera' }).click();
  await page.getByRole('button', { name: 'Inaktivera konto' }).click();
  await page.getByRole('button', { name: /Visa inaktiverade konton/ }).click();
  await expect(createdRow).toContainText('Inaktiverad');
});

test('a mechanic is not shown staff accounts', async ({ page }) => {
  await login(page, ADMIN);
  const mechanic = await createMechanic(page);
  await page.context().clearCookies();
  await login(page, mechanic);

  await expect(
    page.getByRole('heading', { name: 'Inställningar' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Personal' })).toHaveCount(0);
});
