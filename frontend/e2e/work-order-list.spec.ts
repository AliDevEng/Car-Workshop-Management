import { expect, test, type Page } from '@playwright/test';
import { addStockholmDays, stockholmDate } from 'shared';
import { createMechanic } from './accounts';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';
import {
  changeStatus,
  createDraftOrder,
  createStartedOrder,
  post,
} from './orders';

/** F13.7.1 — quick views, filters and pages, all of it in the address. */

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

function view(page: Page, name: string) {
  return page
    .getByRole('group', { name: 'Snabbval' })
    .getByRole('button', { name, exact: true });
}

test('a mechanic moves between the quick views, and the address follows', async ({
  page,
}) => {
  await login(page);
  const mechanic = await createMechanic(page);
  const stamp = String(Date.now());
  await createStartedOrder(page, `pågår ${stamp}`, mechanic.id);
  const waiting = await createStartedOrder(
    page,
    `väntar ${stamp}`,
    mechanic.id,
  );
  await changeStatus(page, waiting.workOrder, 'AWAITING_PARTS');
  const ready = await createStartedOrder(page, `klar ${stamp}`, mechanic.id);
  await changeStatus(page, ready.workOrder, 'READY_FOR_PICKUP');
  const stopped = await createStartedOrder(page, `slut ${stamp}`, mechanic.id);
  await changeStatus(page, stopped.workOrder, 'CANCELLED');

  await page.context().clearCookies();
  await login(page, mechanic);
  await page.goto('/admin/arbetsordrar');
  await expect(view(page, 'Aktiva')).toHaveAttribute('aria-pressed', 'true');

  await view(page, 'Mina').click();
  await expect(page).toHaveURL(new RegExp(`assignedUserId=${mechanic.id}$`));
  const table = page.getByRole('table');
  await expect(table.getByRole('link')).toHaveCount(3);
  await expect(table.getByText(`slut ${stamp}`)).toHaveCount(0);

  await view(page, 'Väntar på delar').click();
  await expect(page).toHaveURL(/\?status=AWAITING_PARTS$/);
  await expect(table.getByText(`väntar ${stamp}`)).toBeVisible();
  await expect(table.getByText(`pågår ${stamp}`)).toHaveCount(0);

  await view(page, 'Klara för hämtning').click();
  await expect(table.getByText(`klar ${stamp}`)).toBeVisible();

  await view(page, 'Alla').click();
  await expect(table.getByText(`slut ${stamp}`)).toBeVisible();
  await page.reload();
  await expect(view(page, 'Alla')).toHaveAttribute('aria-pressed', 'true');
  await expect(table.getByText(`slut ${stamp}`)).toBeVisible();
});

test('the filter panel says what is filtered, and lets go of it again', async ({
  page,
}) => {
  await login(page);
  const mechanic = await createMechanic(page);
  const stamp = String(Date.now());
  await createDraftOrder(page, `utkast ${stamp}`, mechanic.id);
  const today = stockholmDate(new Date());
  const tomorrow = addStockholmDays(today, 1);

  await page.goto(`/admin/arbetsordrar?assignedUserId=${mechanic.id}`);
  const table = page.getByRole('table');
  await expect(table.getByText(`utkast ${stamp}`)).toBeVisible();
  const trigger = page.getByRole('button', { name: /^Filter/ });
  await expect(trigger).toHaveAccessibleName('Filter 1 aktiva');

  await trigger.click();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await panel.getByRole('combobox', { name: 'Filtrera på status' }).click();
  await page.getByRole('option', { name: 'Pågår' }).click();
  await expect(page).toHaveURL(/status=IN_PROGRESS/);
  await panel.getByRole('button', { name: 'Visa arbetsordrar' }).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAccessibleName('Filter 2 aktiva');
  await expect(page.getByText(/^Status: Pågår · Mekaniker: /)).toBeVisible();
  await expect(
    table.getByText('Inga arbetsordrar matchar urvalet.'),
  ).toBeVisible();

  // The date is the day the order was created.
  await page.goto(
    `/admin/arbetsordrar?assignedUserId=${mechanic.id}&createdFrom=${today}&createdTo=${today}`,
  );
  await expect(table.getByText(`utkast ${stamp}`)).toBeVisible();
  await expect(page.getByText(/· Skapade \d/)).toBeVisible();
  await page.goto(
    `/admin/arbetsordrar?assignedUserId=${mechanic.id}&createdFrom=${tomorrow}`,
  );
  await expect(
    table.getByText('Inga arbetsordrar matchar urvalet.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Rensa filter' }).click();
  await expect(page).toHaveURL(/\/admin\/arbetsordrar$/);
  await expect(trigger).toHaveAccessibleName('Filter');
});

test('every page can be reached, and an order leads back to its place', async ({
  page,
}) => {
  await login(page);
  const mechanic = await createMechanic(page);
  const first = await createDraftOrder(page, 'arbete 1', mechanic.id);
  for (let index = 2; index <= 27; index += 1) {
    await post(page, '/work-orders', {
      customerId: first.customer.id,
      vehicleId: first.vehicle.id,
      description: `arbete ${String(index)}`,
      assignedUserId: mechanic.id,
    });
  }

  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(`/admin/arbetsordrar?assignedUserId=${mechanic.id}`);
  const links = page.getByRole('table').getByRole('link');
  await expect(links).toHaveCount(25);
  await expect(links.first()).toContainText('arbete 27');

  // Down the first page, into an order, and back by the browser.
  const low = page.getByRole('table').getByText('arbete 5', { exact: false });
  await low.last().click();
  await expect(page).toHaveURL(/\/admin\/arbetsordrar\/[^?]+$/);
  await page.goBack();
  await expect(low.last()).toBeInViewport();

  await page.getByRole('button', { name: 'Nästa' }).click();
  await expect(links).toHaveCount(2);
  await expect(links.last()).toContainText('arbete 1');
  await expect(page).toHaveURL(/cursor=/);

  await page.reload();
  await expect(links).toHaveCount(2);
  await page.getByRole('button', { name: 'Föregående' }).click();
  await expect(links).toHaveCount(25);
  await expect(page).not.toHaveURL(/cursor=/);
});

test('a phone shows the most used views and keeps the others in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/admin/arbetsordrar');
  await expect(view(page, 'Mina')).toBeVisible();
  await expect(view(page, 'Väntar på delar')).toBeHidden();

  await page.getByRole('button', { name: /^Filter/ }).click();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await panel.getByRole('combobox', { name: 'Filtrera på status' }).click();
  await page.getByRole('option', { name: 'Väntar på delar' }).click();
  await page.keyboard.press('Escape');

  await expect(view(page, 'Väntar på delar')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
