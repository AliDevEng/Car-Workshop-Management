import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';

test.describe.configure({ mode: 'serial', timeout: 60_000 });

/**
 * `pnpm dev` compiles a page the first time it is opened. The document pages
 * are opened by this file alone, and took 4.9 s on a freshly started server.
 */
const FIRST_OPEN = { timeout: 20_000 };

async function login(page: Page, returnTo = '/admin'): Promise<void> {
  await page.goto(`/admin/logga-in?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('E-post').fill(ADMIN_EMAIL);
  await page.getByLabel('Lösenord').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page).toHaveURL(new RegExp(`${returnTo.replace('/', '\\/')}$`));
}

/** `Standardkontroll`, the checklist every protocol uses. */
const REMARK = 'Bromsar, bromsbelägg och bromsskivor';
const CHECKLIST = [
  'Felkoder (diagnos)',
  REMARK,
  'Vätskor — motorolja, kylarvätska, spolarvätska',
  'Däck, mönsterdjup och lufttryck',
  'Batteri och laddning',
  'Belysning, blinkers och torkarblad',
  'Chassi, styrning, stötdämpare och avgassystem',
];

/** Where the init script in the quote test collects CSP violations. */
const CSP_VIOLATIONS = '__cspViolations';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function uniqueStandardPlate(prefix: string): string {
  const now = Date.now();
  const digits = String(now % 100).padStart(2, '0');
  const letter = LETTERS[now % LETTERS.length];
  return `${prefix}${digits}${letter}`;
}

/**
 * Builds a completed work order with two lines — the minimum a quote and a
 * protocol can both be created from — the same steps `work-orders.spec.ts`
 * already drives, repeated here so this file does not depend on run order.
 */
async function createCompletedWorkOrder(
  page: Page,
  customerName: string,
  plate: string,
): Promise<void> {
  await page.goto('/admin/kunder');
  await page.getByRole('button', { name: 'Ny kund' }).click();
  await page.getByLabel('Namn').fill(customerName);
  await page.getByLabel('Telefon').fill('070-555 22 33');
  await page.getByRole('button', { name: 'Skapa kund' }).click();
  // Creating returns to the list; the new customer is its top row.
  await page.getByRole('link', { name: customerName }).first().click();
  await expect(page).toHaveURL(/\/admin\/kunder\/.+/);

  await page.getByRole('button', { name: 'Lägg till fordon' }).click();
  await page.getByLabel('Registreringsnummer').fill(plate);
  await page.getByLabel('Märke').fill('Testmärke');
  await page.getByLabel('Modell').fill('Testmodell');
  await page.getByRole('button', { name: 'Skapa fordon' }).click();
  await expect(page).toHaveURL(/\/admin\/fordon\/.+/);

  await page.goto('/admin/arbetsordrar');
  await page.getByRole('button', { name: 'Ny arbetsorder' }).click();
  await page.getByLabel('Sök fordon').fill(plate);
  // Scoped to the dialog: the list behind it renders its rows twice — a
  // table above `md` and cards below it (UI_UX_AUDIT L2).
  await page
    .getByRole('dialog')
    .getByText(plate.slice(0, 3), { exact: false })
    .first()
    .waitFor();
  await page.locator('.max-h-40 button').first().click();
  await page.getByLabel('Beskrivning').fill('F10 e2e: service');
  await page.getByRole('button', { name: 'Skapa arbetsorder' }).click();
  await expect(page).toHaveURL(/\/admin\/arbetsordrar\/.+/);

  await page.getByRole('button', { name: 'Lägg till rad' }).click();
  await page.getByRole('dialog').getByLabel('Typ').click();
  await page.getByRole('option', { name: 'Arbete' }).click();
  await page.getByRole('dialog').getByLabel('Beskrivning').fill('Service');
  await page.getByRole('dialog').getByLabel('Antal').fill('1');
  // Entered including VAT; 1 000 kr including 25 % is the 800 kr excluding
  // VAT this fixture's later assertions are written against.
  await page.getByRole('dialog').getByLabel('Á-pris (inkl. moms)').fill('1000');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Lägg till rad' })
    .click();
  await expect(page.getByText('Raden är tillagd.')).toBeVisible();

  // Straight from `DRAFT` to `COMPLETED` (decision log 2026-12-21) — there is
  // no "Påbörja arbetet" step on a draft any more.
  await page
    .getByRole('button', { name: 'Slutför arbetsorder' })
    .first()
    .click();
  await page.locator('#complete-odometer-out').fill('12345');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Slutför arbetsorder' })
    .click();
  await expect(page.getByText('Arbetsordern är slutförd.')).toBeVisible();
  await page.getByRole('tab', { name: 'Dokument' }).click();
  await expect(page).toHaveURL(/\?flik=dokument$/);
}

test.describe('quotes and service protocols (F10)', () => {
  const stamp = Date.now();
  const customerName = `F10 E2E ${stamp}`;
  const plate = uniqueStandardPlate('DOC');

  test('a quote can be created, sent, previewed, accepted and revised (F10.1, F10.2, F10.5, F10.6)', async ({
    page,
  }) => {
    await page.addInitScript((key: string) => {
      const store: string[] = [];
      Reflect.set(window, key, store);
      document.addEventListener('securitypolicyviolation', (event) => {
        // The path says which step of the flow it happened on.
        store.push(
          `${event.violatedDirective} ${event.blockedURI} on ${location.pathname}`,
        );
      });
    }, CSP_VIOLATIONS);
    await login(page);
    await createCompletedWorkOrder(page, customerName, plate);

    await page.getByRole('button', { name: 'Skapa offert' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Skapa offert' })
      .click();

    // Navigated to the new quote's own page.
    await expect(page).toHaveURL(/\/offerter\/.+/, FIRST_OPEN);
    await expect(
      page.getByRole('heading', { name: /Utkast v1/ }),
    ).toBeVisible();
    await expect(page.getByText('Utkast', { exact: true })).toBeVisible();
    // The frontend never recalculates a total — this is `workOrder.totals`
    // read straight off the quote (F10.6.3): 800 kr net + 25 % VAT.
    await expect(page.getByText('1 000,00 kr', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Skicka offert' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Skicka offert' })
      .click();
    await expect(page.getByText('Offerten är skickad.')).toBeVisible();
    await expect(page.getByText('Skickad', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /^OF-\d{4}-/ }),
    ).toBeVisible();

    // F10.5.1 — the inline PDF preview loads (a real fetched blob, not a
    // broken frame) and the download fallback points at the real file.
    await expect(page.locator('iframe')).toHaveAttribute('src', /^blob:/, {
      timeout: 15_000,
    });
    // H3.1: the page policy allows exactly this frame (`frame-src blob:`).
    // Checked here because this is the one flow that renders a real preview.
    expect(
      await page.evaluate(
        (key: string) => Reflect.get(window, key) as unknown,
        CSP_VIOLATIONS,
      ),
    ).toEqual([]);
    await expect(page.getByRole('link', { name: 'Ladda ner' })).toHaveAttribute(
      'href',
      /\/api\/documents\/.+\/file/,
    );

    await page.getByRole('button', { name: 'Registrera accepterad' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Registrera accepterad' })
      .click();
    await expect(
      page.getByText('Svaret är registrerat: accepterad.'),
    ).toBeVisible();
    await expect(page.getByText('Accepterad', { exact: true })).toBeVisible();

    // F10.2.3 — a sent (here: accepted) quote is read-only; only a new
    // version is on offer, and it explains why.
    await expect(
      page.getByText('En skickad offert är skrivskyddad.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Skapa ny version' }).click();
    await expect(
      page.getByText('En ny version av offerten är skapad.'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Utkast v2/ }),
    ).toBeVisible();

    // Back on the work order, both versions are listed (F10.2.1).
    await page
      .getByRole('navigation', { name: 'Brödsmulor' })
      .getByRole('link', { name: /^AO-/ })
      .click();
    await expect(page).toHaveURL(/\?flik=dokument$/);
    await expect(page.getByText(/Utkast v2/)).toBeVisible();
    await expect(page.getByText(/^OF-\d{4}-/)).toBeVisible();
  });

  test('a service protocol requires every checklist item answered, then finalises and can be corrected (F10.3, F10.4, F10.6)', async ({
    page,
  }) => {
    await login(page);
    const protocolPlate = uniqueStandardPlate('PRO');
    const protocolCustomer = `${customerName} protokoll`;
    await createCompletedWorkOrder(page, protocolCustomer, protocolPlate);

    await page.getByRole('link', { name: 'Skapa serviceprotokoll' }).click();
    await expect(page).toHaveURL(/\/protokoll\/ny$/, FIRST_OPEN);

    // The standard checklist is there from the start; nothing is chosen.
    for (const label of CHECKLIST) {
      await expect(page.getByRole('group', { name: label })).toBeVisible();
    }

    await page.getByRole('button', { name: 'Skapa protokoll' }).click();
    await expect(
      page.getByText(`${String(CHECKLIST.length)} punkter saknar svar.`),
    ).toBeVisible();
    await expect(page.getByText('Obesvarad')).toHaveCount(CHECKLIST.length);
    await expect(page).toHaveURL(/\/protokoll\/ny$/);

    for (const label of CHECKLIST) {
      await page
        .getByRole('group', { name: label })
        .getByRole('button', {
          name: label === REMARK ? 'Anmärkning' : 'Utan anmärkning',
          exact: true,
        })
        .click();
    }
    await expect(page.getByText('Obesvarad')).toHaveCount(0);

    await page.locator('#protocol-odometer').fill('1234,5');

    await page.getByRole('button', { name: 'Skapa protokoll' }).click();
    await expect(
      page.getByText('Serviceprotokollet är skapat som utkast.'),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/protokoll\/[^/]+$/, FIRST_OPEN);
    await expect(page.getByText('Utkast', { exact: true })).toBeVisible();

    await page
      .getByRole('button', { name: 'Finalisera serviceprotokoll' })
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Finalisera serviceprotokoll' })
      .click();
    await expect(
      page.getByText('Serviceprotokollet är finaliserat.'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /^SP-\d{4}-/ }),
    ).toBeVisible();
    await expect(
      page.getByText('Finaliserad', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.locator('iframe')).toHaveAttribute('src', /^blob:/, {
      timeout: 15_000,
    });

    // F10.4's "immutable once finalised": the answer form is gone, replaced
    // by a read-only checklist summary.
    await expect(
      page.getByRole('button', { name: 'Finalisera serviceprotokoll' }),
    ).toHaveCount(0);

    await page.getByRole('link', { name: 'Skapa korrigering' }).click();
    await expect(page).toHaveURL(/\/protokoll\/ny\?korrigera=.+/);
    // Pre-filled from the original (§6.7's correction, not a blank form).
    for (const label of CHECKLIST) {
      await expect(page.getByRole('group', { name: label })).toBeVisible();
    }
    await expect(page.getByText('Obesvarad')).toHaveCount(0);
  });
});
