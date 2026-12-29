import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from 'shared';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

/**
 * The matcher decides which URLs get the Content-Security-Policy, so a mistake
 * is a page served without one. Next compiles the `source` itself; anchoring
 * the same expression here is faithful for this pattern, which uses only a
 * negative lookahead.
 */
const source = config.matcher[0];
if (source === undefined) {
  throw new Error('proxy.ts declares no matcher');
}
const matcher = new RegExp(`^${source}$`);

describe('proxy matcher', () => {
  it.each([
    '/',
    '/tjanster',
    '/tjanster/bilservice',
    '/boka/tack',
    '/admin',
    '/admin/logga-in',
    '/admin/kunder/0190-abc',
    '/robots.txt',
  ])('covers the document %s', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each([
    // Paths that look like files but are routes: the admin catch-all and the
    // public 404 render HTML for them, so they must not escape the policy.
    '/admin/anything.png',
    '/admin/a.b.c',
    '/tjanster/x.css',
    '/finns-inte.js',
  ])('still covers %s, which only looks like a file', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each([
    '/api',
    '/api/health',
    '/api/auth/login',
    '/_next/static/chunks/app.js',
    '/_next/image',
    '/images/mr-automotive-logo-black.png',
    '/images/services/brakes.webp',
  ])('skips the non-document %s', (path) => {
    expect(matcher.test(path)).toBe(false);
  });

  it('does not mistake a page whose name starts with "api" for the API', () => {
    expect(matcher.test('/apiary')).toBe(true);
  });
});

/**
 * What the proxy hands Next: the request headers it overrides travel as
 * `x-middleware-request-*` on the response, which is how the nonce reaches the
 * root layout and Next's own script tags.
 */
function run(path: string, headers: Record<string, string> = {}) {
  const response = proxy(
    new NextRequest(`http://localhost${path}`, { headers }),
  );
  const policy = response.headers.get('content-security-policy');
  return {
    response,
    policy,
    policyNonce: /'nonce-([^']+)'/.exec(policy ?? '')?.[1],
    requestNonce: response.headers.get('x-middleware-request-x-nonce'),
    requestPolicy: response.headers.get(
      'x-middleware-request-content-security-policy',
    ),
  };
}

describe('proxy', () => {
  it('gives a document the policy, and Next the same nonce on the request', () => {
    const { policy, policyNonce, requestNonce, requestPolicy } = run('/');
    expect(policyNonce).toBeDefined();
    expect(requestNonce).toBe(policyNonce);
    expect(requestPolicy).toBe(policy);
  });

  it('uses a fresh nonce for every request', () => {
    expect(run('/').policyNonce).not.toBe(run('/').policyNonce);
  });

  it('never keeps a nonce or a policy the client sent', () => {
    const { policyNonce, requestNonce, requestPolicy } = run('/', {
      'x-nonce': 'ATTACKER',
      'content-security-policy': "script-src 'nonce-ATTACKER'",
    });
    expect(requestNonce).toBe(policyNonce);
    expect(requestNonce).not.toBe('ATTACKER');
    expect(requestPolicy).not.toContain('ATTACKER');
  });

  it.each([
    ['next-router-prefetch', '1'],
    ['purpose', 'prefetch'],
    ['sec-purpose', 'prefetch'],
  ])('still applies the policy to a request with %s: %s', (key, value) => {
    // Header-based skips are client-controlled: a production build answered
    // `Purpose: prefetch` with a full HTML document and no policy.
    expect(run('/', { [key]: value }).policyNonce).toBeDefined();
  });

  it('sends an admin visitor without a session to the login page', () => {
    const { response } = run('/admin/kunder?sida=2');
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/admin/logga-in');
    expect(location.searchParams.get('returnTo')).toBe('/admin/kunder?sida=2');
  });

  it('lets an admin visitor with a session cookie through, with the policy', () => {
    const { response, policyNonce } = run('/admin/kunder', {
      cookie: `${SESSION_COOKIE_NAME}=x`,
    });
    expect(response.headers.get('location')).toBeNull();
    expect(policyNonce).toBeDefined();
  });

  it('serves the login page itself without redirecting', () => {
    const { response, policyNonce } = run('/admin/logga-in');
    expect(response.headers.get('location')).toBeNull();
    expect(policyNonce).toBeDefined();
  });

  it('rewrites an unknown service to a 404, still carrying the nonce', () => {
    const { response, policyNonce, requestNonce } = run('/tjanster/finns-inte');
    expect(response.headers.get('x-middleware-rewrite')).toMatch(
      /\/not-found-service$/,
    );
    expect(requestNonce).toBe(policyNonce);
  });

  it('does not rewrite a real service', () => {
    const { response } = run('/tjanster/bilservice');
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  });
});
