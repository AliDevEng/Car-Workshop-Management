import { expect, test, type Page } from '@playwright/test';
import { login } from './accounts';
import { addLine, changeStatus, createDraftOrder, post } from './orders';

/** F13.7.4 — the page says "saved" only when every field on it is. */

const saved = (page: Page) => page.getByText('Alla ändringar sparade');

/** Refuses writes whose address matches until the returned function is called. */
async function breakWrites(page: Page, address: RegExp) {
  await page.route(address, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 503,
          json: {
            error: { code: 'UNAVAILABLE', message: 'Servern är nere.' },
          },
        })
      : route.fallback(),
  );
  return () => page.unroute(address);
}

async function openOrderWithLine(page: Page, description: string) {
  await login(page);
  const { workOrder: draft } = await createDraftOrder(page, description);
  const workOrder = await addLine(page, draft.id, 'Felsökning');
  await page.goto(`/admin/arbetsordrar/${workOrder.id}`);
  await expect(saved(page)).toBeVisible();
  return workOrder;
}

test('a field that failed is not hidden by one that was saved', async ({
  page,
}) => {
  const { id } = await openOrderWithLine(page, 'spara');
  const repair = await breakWrites(page, /\/lines\//);

  const quantity = page.getByLabel('Antal', { exact: true });
  await quantity.fill('2');
  await quantity.blur();
  const failure = page.getByText('Inte sparat: Antal på ”Felsökning”');
  await expect(failure).toBeVisible();
  await expect(quantity).toHaveAttribute('aria-invalid', 'true');

  const note = page.getByLabel('Intern anteckning');
  await note.fill('Ring kunden först');
  await note.blur();
  await expect(page.getByText('Sparat', { exact: true })).toBeVisible();
  await expect(failure).toBeVisible();
  await expect(saved(page)).toHaveCount(0);

  // Neither another tab nor completing may lose it.
  await page.getByRole('tab', { name: 'Dokument' }).click();
  await expect(failure).toBeVisible();
  await page.getByRole('button', { name: 'Slutför arbetsorder' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Mätarställning ut/).fill('500');
  await expect(dialog.getByText(/Stäng och åtgärda det först/)).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Slutför arbetsorder' }),
  ).toBeDisabled();
  await dialog.getByRole('button', { name: 'Avbryt' }).click();
  await page.getByRole('tab', { name: 'Arbete' }).click();
  await expect(quantity).toHaveValue('2');

  // Leaving asks first.
  let question = '';
  page.once('dialog', (asked) => {
    question = asked.message();
    void asked.dismiss();
  });
  await page.getByRole('link', { name: /^Fordon:/ }).click();
  await expect.poll(() => question).toContain('inte är sparade');
  await expect(page).toHaveURL(new RegExp(id));

  await repair();
  await page.getByRole('button', { name: 'Försök igen' }).click();
  await expect(saved(page)).toBeVisible();
  // 2 × 800 kr, as the server counted it.
  await expect(page.getByText('1 600,00 kr').first()).toBeVisible();
  await page.reload();
  await expect(quantity).toHaveValue('2');
});

test('what cannot be read or may not be empty is not saved', async ({
  page,
}) => {
  await openOrderWithLine(page, 'oläsligt');
  let writes = 0;
  page.on('request', (request) => {
    writes += request.method() === 'PATCH' ? 1 : 0;
  });

  const reading = page.getByLabel('Mätarställning in');
  await reading.fill('12x');
  await reading.blur();
  await expect(page.getByText('Inte sparat: Mätarställning in')).toBeVisible();
  // Sending the same thing again would not help.
  await expect(page.getByRole('button', { name: 'Försök igen' })).toHaveCount(
    0,
  );
  const line = page.getByRole('listitem').getByLabel('Beskrivning');
  await line.fill(' ');
  await line.blur();
  await expect(
    page.getByText('Beskrivningen får inte vara tom.'),
  ).toBeVisible();
  await expect(page.getByText('2 ändringar är inte sparade')).toBeVisible();
  expect(writes).toBe(0);

  await reading.fill('1200');
  await reading.blur();
  await line.fill('Felsökning');
  await line.blur();
  await expect(saved(page)).toBeVisible();
  expect(writes).toBe(1);
});

test('fields left in quick succession do not conflict with each other', async ({
  page,
}) => {
  await openOrderWithLine(page, 'snabbt');
  // Slow enough that every field is left before the first answer.
  await page.route(/\/api\/work-orders\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fallback();
  });
  await page.getByLabel('Beskrivning').first().fill('Service');
  await page.getByLabel('Intern anteckning').fill('Nyckel i skåpet');
  await page.getByLabel('Antal', { exact: true }).fill('3');
  await page.getByLabel('Mätarställning in').fill('1000');
  await page.getByLabel('Mätarställning ut').fill('1001');
  await expect(page.getByText('Sparar …').first()).toBeVisible();

  // Completing at once waits for them, and sees the reading just entered.
  await page.getByRole('button', { name: 'Slutför arbetsorder' }).click();
  const dialog = page.getByRole('dialog', { name: 'Slutför arbetsorder' });
  await expect(dialog.getByLabel(/Mätarställning ut/)).toHaveValue('1001');
  await dialog.getByRole('button', { name: 'Slutför arbetsorder' }).click();
  await expect(page.getByText('Arbetsordern är slutförd.')).toBeVisible();

  await page.unrouteAll({ behavior: 'wait' });
  await page.reload();
  await expect(page.getByLabel('Beskrivning').first()).toHaveValue('Service');
  await expect(page.getByLabel('Beskrivning').first()).toBeDisabled();
  await expect(page.getByLabel('Antal', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('Intern anteckning')).toHaveValue(
    'Nyckel i skåpet',
  );
  // Nothing on a locked order needs saving, and it does not say so.
  await expect(saved(page)).toHaveCount(0);
});

test('a colleague’s change is a conflict even behind the user’s own save', async ({
  page,
}) => {
  const order = await openOrderWithLine(page, 'kö');
  await changeStatus(page, order, 'IN_PROGRESS');
  await page.route(/\/lines\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fallback();
  });

  // The line has no version, so it is saved, and its answer holds the change.
  await page.getByLabel('Antal', { exact: true }).fill('2');
  const description = page.getByLabel('Beskrivning').first();
  await description.fill('Min text');
  await description.blur();
  await expect(
    page.getByRole('dialog', { name: 'Arbetsordern har ändrats' }),
  ).toContainText('Min text');
  await expect(page.getByText('Pågår', { exact: true })).toBeVisible();
});

test('a conflict keeps what was typed until the order is reloaded', async ({
  page,
}) => {
  const order = await openOrderWithLine(page, 'krock');
  // Somebody else starts the job.
  await changeStatus(page, order, 'IN_PROGRESS');

  const description = page.getByLabel('Beskrivning').first();
  await description.fill('Min text');
  await description.blur();
  const dialog = page.getByRole('dialog', { name: 'Arbetsordern har ändrats' });
  await expect(dialog).toContainText('Min text');
  await dialog.getByRole('button', { name: 'Fortsätt redigera' }).click();
  await expect(description).toHaveValue('Min text');
  await expect(page.getByText('Inte sparat: Beskrivning')).toBeVisible();

  await page.getByRole('button', { name: 'Försök igen' }).click();
  await dialog.getByRole('button', { name: 'Ladda om' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(description).toHaveValue('krock');
  await expect(saved(page)).toBeVisible();
  await expect(page.getByText('Pågår', { exact: true })).toBeVisible();
});

test('an order somebody else has locked shows only what is saved', async ({
  page,
}) => {
  const order = await openOrderWithLine(page, 'låst');
  await post(page, `/work-orders/${order.id}/status`, {
    status: 'COMPLETED',
    version: order.version,
    odometerKmOut: 10_000,
  });

  const quantity = page.getByLabel('Antal', { exact: true });
  await quantity.fill('9');
  await quantity.blur();
  await expect(page.getByText(/^Inte sparat: Antal/)).toBeVisible();
  const description = page.getByLabel('Beskrivning').first();
  await description.fill('för sent');
  await description.blur();
  await page.getByRole('button', { name: 'Ladda om' }).click();

  await expect(page.getByText(/^Arbetsordern är låst/)).toBeVisible();
  await expect(quantity).toBeDisabled();
  await expect(quantity).toHaveValue('1');
  await expect(description).toHaveValue('låst');
  await expect(page.getByText(/^Inte sparat/)).toHaveCount(0);
});
