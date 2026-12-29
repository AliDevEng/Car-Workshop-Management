import { defineConfig, devices } from '@playwright/test';

// `E2E_PORT` points the suite at a server that is already running — chiefly a
// production build behind the same-origin proxy, which is the only place the
// page Content-Security-Policy (e2e/csp.spec.ts) can be verified honestly.
const PORT = Number(process.env['E2E_PORT'] ?? 3000);
// `E2E_BASE_URL` points at a full production stack behind Caddy, which serves
// its own internal CA over HTTPS when no real domain is set. It wins over
// `E2E_PORT`, and is what lets the suite exercise the hardened containers
// (infra/docker-compose.yml) rather than a dev server.
const externalBaseURL = process.env['E2E_BASE_URL'];
const baseURL = externalBaseURL ?? `http://localhost:${PORT}`;

/**
 * The specs that change the company's own details, or read the exact values.
 * There is one set of them for the whole database, so these take turns in a
 * single worker, also under `--repeat-each`.
 */
const COMPANY_DETAILS_SPECS = [
  '**/company-details.spec.ts',
  '**/workshop-identity.spec.ts',
];
const chrome = { ...devices['Desktop Chrome'], channel: 'chrome' };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Every worker calls the API from this one machine, and it allows 300 calls a
  // minute per address. With a worker per two cores the suite goes past that
  // and unrelated tests fail on 429.
  workers: 2,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: 'html',
  use: {
    baseURL,
    ignoreHTTPSErrors: externalBaseURL !== undefined,
    trace: 'on-first-retry',
  },
  /*
   * `channel: 'chrome'` drives the Chrome already installed on the machine
   * rather than Playwright's bundled build. Both are Chromium, and the
   * stable channel is closer to what a customer runs — but the reason it is
   * pinned here is practical: `playwright install chromium` reaches
   * `cdn.playwright.dev`, which is not available from every network this
   * project is developed on, and an E2E suite that cannot start is an E2E
   * suite nobody runs. CI, which can reach the CDN, may drop the channel.
   */
  projects: [
    { name: 'chromium', testIgnore: COMPANY_DETAILS_SPECS, use: chrome },
    {
      name: 'company-details',
      testMatch: COMPANY_DETAILS_SPECS,
      workers: 1,
      use: chrome,
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: baseURL,
    ignoreHTTPSErrors: externalBaseURL !== undefined,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
