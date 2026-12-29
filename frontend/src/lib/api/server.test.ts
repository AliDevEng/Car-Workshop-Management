import { healthResponseSchema, SESSION_COOKIE_NAME } from 'shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchServer } from './server';

const incoming = vi.hoisted(() => ({
  headers: new Headers(),
  cookies: new Map<string, { value: string }>(),
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(incoming.headers),
  cookies: () => Promise.resolve(incoming.cookies),
}));

describe('apiFetchServer', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv('INTERNAL_API_URL', 'http://backend.internal:3001');
    fetchMock
      .mockReset()
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ status: 'ok', version: '0.1.0', uptime: 1 }),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function sentHeaders(): Promise<Headers> {
    await apiFetchServer('/health', healthResponseSchema);
    return new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers);
  }

  it("passes on the visitor's address, so each has their own rate limit", async () => {
    incoming.headers = new Headers({ 'x-forwarded-for': '203.0.113.7' });

    expect((await sentHeaders()).get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('forwards the session and nothing else the browser sent', async () => {
    incoming.headers = new Headers({ 'user-agent': 'a browser' });
    incoming.cookies = new Map([
      [SESSION_COOKIE_NAME, { value: 'abc' }],
      ['other', { value: 'secret' }],
    ]);

    expect(Object.fromEntries(await sentHeaders())).toEqual({
      cookie: `${SESSION_COOKIE_NAME}=abc`,
    });
  });
});
