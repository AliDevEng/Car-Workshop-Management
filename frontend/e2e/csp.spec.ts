import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './credentials';

/**
 * H3.1 — the page Content-Security-Policy, proven in a browser.
 *
 * Run this against a **production build**, not `pnpm dev`: the development
 * policy is deliberately looser (`'unsafe-eval'`, inline styles), so a pass
 * there says nothing about what customers get. Start the built server behind
 * the same-origin proxy and point the suite at it with `E2E_PORT`.
 *
 * A violation is whatever the browser itself reports through the
 * `securitypolicyviolation` event — not a string match on console output — so
 * a blocked script, style element, font, image, frame or request all count.
 */

interface Violation {
  readonly directive: string;
  readonly blocked: string;
  readonly source: string;
}

const VIOLATIONS_KEY = '__cspViolations';

async function recordViolations(page: Page): Promise<void> {
  await page.addInitScript((key: string) => {
    const store: Violation[] = [];
    Reflect.set(window, key, store);
    document.addEventListener('securitypolicyviolation', (event) => {
      store.push({
        directive: event.violatedDirective,
        blocked: event.blockedURI,
        source: `${event.sourceFile}:${String(event.lineNumber)}`,
      });
    });
  }, VIOLATIONS_KEY);
}

async function violations(page: Page): Promise<unknown> {
  return page.evaluate(
    (key: string) => Reflect.get(window, key) as unknown,
    VIOLATIONS_KEY,
  );
}

async function login(page: Page, returnTo: string): Promise<void> {
  await page.goto(`/admin/logga-in?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('E-post').fill(ADMIN_EMAIL);
  await page.getByLabel('Lösenord').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: /logga in/i }).click();
  await expect(page).toHaveURL(
    (url) => !url.pathname.startsWith('/admin/logga-in'),
  );
}

const PUBLIC_ROUTES = [
  '/',
  '/tjanster',
  '/tjanster/bilservice',
  '/om-oss',
  '/kontakt',
  '/boka',
  '/integritetspolicy',
  '/finns-inte',
  '/tjanster/finns-inte',
] as const;

const ADMIN_ROUTES = [
  '/admin',
  '/admin/kunder',
  '/admin/fordon',
  '/admin/lager',
  '/admin/bokningar',
  '/admin/arbetsordrar',
  '/admin/installningar',
] as const;

test.describe('page Content-Security-Policy', () => {
  test('every document carries a policy with a fresh nonce', async ({
    request,
  }) => {
    const first = await request.get('/');
    const second = await request.get('/');

    const policy = first.headers()['content-security-policy'];
    expect(policy).toBeDefined();
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);

    const nonceOf = (value: string | undefined): string | undefined =>
      /'nonce-([^']+)'/.exec(value ?? '')?.[1];
    const firstNonce = nonceOf(policy);
    const secondNonce = nonceOf(second.headers()['content-security-policy']);
    expect(firstNonce).toBeDefined();
    expect(secondNonce).toBeDefined();
    expect(firstNonce).not.toBe(secondNonce);
  });

  test("Next's own scripts carry the nonce the header announces", async ({
    request,
  }) => {
    const response = await request.get('/');
    const nonce = /'nonce-([^']+)'/.exec(
      response.headers()['content-security-policy'] ?? '',
    )?.[1];
    expect(nonce).toBeDefined();

    const html = await response.text();
    const scriptTags = html.match(/<script\b[^>]*>/g) ?? [];
    const executable = scriptTags.filter(
      (tag) => !tag.includes('application/ld+json'),
    );
    expect(executable.length).toBeGreaterThan(0);
    for (const tag of executable) {
      expect(tag).toContain(`nonce="${nonce ?? ''}"`);
    }
  });

  test('markup an attacker injected into the page does not run', async ({
    page,
  }) => {
    // The realistic attack is HTML that reaches the document unescaped, so
    // the test rewrites the server's response rather than calling
    // `document.createElement` from the test: a script created by code the
    // browser already trusts (here, the automation protocol) inherits that
    // trust under `strict-dynamic` and proves nothing.
    await page.route('**/*', async (route) => {
      const request = route.request();
      if (request.resourceType() !== 'document') {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      const html = (await response.text()).replace(
        '</body>',
        [
          '<script>window.__injectedScript = true;</script>',
          '<img src="x" onerror="window.__injectedHandler = true">',
          '</body>',
        ].join(''),
      );
      await route.fulfill({ response, body: html });
    });

    await recordViolations(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const ran = await page.evaluate(() => ({
      script: Reflect.get(window, '__injectedScript') === true,
      handler: Reflect.get(window, '__injectedHandler') === true,
    }));
    expect(ran).toEqual({ script: false, handler: false });

    // The browser reported the block itself, which is the proof the policy is
    // what stopped them rather than something else.
    expect(JSON.stringify(await violations(page))).toContain('script-src');
  });

  for (const route of PUBLIC_ROUTES) {
    test(`public ${route} raises no violation`, async ({ page }) => {
      await recordViolations(page);
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      expect(await violations(page)).toEqual([]);
    });
  }

  test('the booking overlay opens without a violation', async ({ page }) => {
    await recordViolations(page);
    await page.goto('/');
    await page
      .locator('button[aria-haspopup="dialog"]:visible')
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test('the login page raises no violation', async ({ page }) => {
    await recordViolations(page);
    await page.goto('/admin/logga-in');
    await page.waitForLoadState('networkidle');
    expect(await violations(page)).toEqual([]);
  });

  test('signed-in admin pages raise no violation', async ({ page }) => {
    await recordViolations(page);
    await login(page, '/admin');

    for (const route of ADMIN_ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      expect(await violations(page), route).toEqual([]);
    }
  });
});
