import { expect, test, type Page } from '@playwright/test';
import { workOrderResponseSchema } from 'shared';
import { createMechanic } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';
import { createDraftOrder, createStartedOrder, post } from './orders';

/** F13.7.2–F13.7.5 — one order: the header, the tabs and what is saved. */

async function login(
  page: Page,
  account = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
): Promise<void> {
  await page.goto('/admin/logga-in?returnTo=%2Fadmin');
  await page.getByLabel('E-post').fill(account.email);
  await page.getByLabel('Lösenord').fill(account.password);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

async function addLine(page: Page, orderId: string, description: string) {
  const { workOrder } = workOrderResponseSchema.parse(
    await post(page, `/work-orders/${orderId}/lines`, {
      type: 'LABOUR',
      description,
      quantity: '1',
      unit: 'HOUR',
      unitPriceOre: 80_000,
      vatRateBps: 2500,
    }),
  );
  return workOrder;
}

test('the header offers the next step, and keeps cancelling in the menu', async ({
  page,
}) => {
  await login(page);
  const { workOrder } = await createStartedOrder(page, 'huvudet');
  await page.goto(`/admin/arbetsordrar/${workOrder.id}`);
  await expect(
    page.getByRole('heading', { level: 1, name: workOrder.number ?? '' }),
  ).toBeVisible();
  const more = page.getByRole('button', { name: 'Fler åtgärder' });
  await expect(
    page.getByRole('button', { name: 'Avbryt arbetsorder' }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Klar för upphämtning' }).click();
  await expect(
    page.getByRole('button', { name: 'Slutför arbetsorder' }),
  ).toBeVisible();

  // The menu and its question give focus back when nothing is chosen.
  await more.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Avbryt arbetsorder' }).click();
  const question = page.getByRole('dialog', { name: 'Avbryt arbetsorder' });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(more).toBeFocused();

  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Avbryt arbetsorder' }).click();
  await question.getByRole('button', { name: 'Avbryt arbetsorder' }).click();
  await expect(page.getByText('Avbruten', { exact: true })).toBeVisible();
  // Nothing is left to do, so the menu is gone and the title has focus.
  await expect(more).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByLabel('Beskrivning').first()).toBeDisabled();
});

test('the header stays in sight on a phone without filling it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const { workOrder } = await createStartedOrder(page, 'mobilen');
  await page.goto(`/admin/arbetsordrar/${workOrder.id}`);
  const next = page.getByRole('button', { name: 'Klar för upphämtning' });
  await expect(next).toBeVisible();

  await page.getByLabel('Mätarställning ut').scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport();
  const header = await page.locator('main header').boundingBox();
  expect(header?.height).toBeLessThan(130);
});

test('a mechanic reads the history, removed lines included', async ({
  page,
}) => {
  await login(page);
  const mechanic = await createMechanic(page);
  const { workOrder } = await createDraftOrder(page, 'historiken', mechanic.id);
  await addLine(page, workOrder.id, 'Byte av kylare');

  await page.context().clearCookies();
  await login(page, mechanic);
  await page.goto(`/admin/arbetsordrar/${workOrder.id}`);
  await page.getByRole('button', { name: 'Ta bort rad' }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Ta bort rad' })
    .click();
  await expect(page.getByText('Raden är borttagen.')).toBeVisible();

  await page.getByRole('tab', { name: 'Historik' }).click();
  await expect(page).toHaveURL(/\?flik=historik$/);
  const events = page.getByRole('tabpanel').getByRole('listitem');
  await expect(events).toHaveCount(3);
  await expect(events.nth(0)).toContainText('Tog bort raden ”Byte av kylare”');
  await expect(events.nth(0)).toContainText('E2E Mekaniker');
  await expect(events.nth(1)).toContainText('Lade till raden');
  await expect(events.nth(2)).toContainText('Skapade arbetsordern');

  await page.reload();
  await expect(events).toHaveCount(3);
});

test('the way back leads to the list as it was', async ({ page }) => {
  await login(page);
  const mechanic = await createMechanic(page);
  await createDraftOrder(page, 'tillbaka', mechanic.id);
  await page.goto(
    `/admin/arbetsordrar?status=DRAFT&assignedUserId=${mechanic.id}`,
  );
  await page.getByRole('table').getByRole('link').click();
  await page.getByRole('tab', { name: 'Dokument' }).click();
  await page
    .getByRole('link', { name: 'Tillbaka till arbetsordrarna' })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`\\?status=DRAFT&assignedUserId=${mechanic.id}$`),
  );
  await expect(page.getByRole('table').getByRole('link')).toHaveCount(1);
});
