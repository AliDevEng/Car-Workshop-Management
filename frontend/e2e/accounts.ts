import { expect, type Page } from '@playwright/test';
import { CSRF_COOKIE_NAME, CSRF_TOKEN_HEADER, idSchema } from 'shared';
import { z } from 'zod';

/** The headers a signed-in page needs to write through the API directly. */
export async function csrfHeaders(page: Page): Promise<Record<string, string>> {
  const cookies = await page.context().cookies();
  const token = cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME);
  return { [CSRF_TOKEN_HEADER]: token?.value ?? '' };
}

/**
 * A mechanic of the test's own. The development seed creates administrators
 * only, so a test must not assume a mechanic is already there. Call it on a
 * page signed in as an administrator.
 */
export async function createMechanic(page: Page): Promise<{
  readonly id: string;
  readonly email: string;
  readonly password: string;
}> {
  const stamp = `${Date.now().toString()}.${Math.random().toString(36).slice(2, 8)}`;
  const account = {
    email: `e2e.mekaniker.${stamp}@mrautomotive.se`,
    password: `e2e-losenord-${stamp}`,
  };
  const response = await page.request.post('/api/users', {
    headers: await csrfHeaders(page),
    data: { ...account, name: 'E2E Mekaniker', role: 'MECHANIC' },
  });
  expect(response.ok()).toBe(true);
  const { id } = z.object({ id: idSchema }).parse(await response.json());
  return { id, ...account };
}
