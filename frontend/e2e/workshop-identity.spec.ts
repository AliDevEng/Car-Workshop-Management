import { expect, test } from '@playwright/test';

/**
 * The workshop's exact name and numbers on the website. Apart from
 * `public-site.spec.ts` because `company-details.spec.ts` changes them:
 * `playwright.config.ts` never runs the two at the same time.
 */
test.describe('the workshop on the website', () => {
  test('uses the current workshop identity and direct WhatsApp links', async ({
    page,
  }) => {
    await page.goto('/kontakt');

    await expect(
      page.getByRole('link', { name: 'M&R AUTOMOTIVE, startsida' }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: '+46 765 79 54 90', exact: true }).first(),
    ).toHaveAttribute('href', 'tel:+46765795490');
    await expect(
      page.getByRole('link', { name: '+46 737 01 84 04', exact: true }).first(),
    ).toHaveAttribute('href', 'tel:+46737018404');

    const primaryWhatsApp = page.getByRole('link', {
      name: 'Skriv till oss på WhatsApp, +46 765 79 54 90',
    });
    const whatsappUrl = new URL(
      (await primaryWhatsApp.getAttribute('href')) ?? '',
    );
    expect(whatsappUrl.origin).toBe('https://wa.me');
    expect(whatsappUrl.pathname).toBe('/46765795490');
    expect(whatsappUrl.searchParams.get('text')).toBe(
      'Hej! Jag har en fråga gällande service och reparation av bil.',
    );
  });

  test('brand and WhatsApp action stay inside phone, tablet and desktop views', async ({
    page,
  }) => {
    for (const width of [320, 390, 640, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');

      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const headerControls = page.locator(
        '.site-header a, .site-header button, .site-header summary',
      );
      const visibleBoxes = [];
      for (const control of await headerControls.all()) {
        if (!(await control.isVisible())) continue;
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        if (box === null) continue;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        for (const previous of visibleBoxes) {
          const overlapX =
            Math.min(previous.x + previous.width, box.x + box.width) -
            Math.max(previous.x, box.x);
          const overlapY =
            Math.min(previous.y + previous.height, box.y + box.height) -
            Math.max(previous.y, box.y);
          expect(overlapX <= 1 || overlapY <= 1).toBe(true);
        }
        visibleBoxes.push(box);
      }

      for (const locator of [
        page.getByRole('link', { name: 'M&R AUTOMOTIVE, startsida' }).first(),
        page.getByRole('link', {
          name: 'Skriv till oss på WhatsApp, +46 765 79 54 90',
        }),
      ]) {
        const box = await locator.boundingBox();
        expect(box).not.toBeNull();
        expect(box?.x).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      }
    }
  });
});
