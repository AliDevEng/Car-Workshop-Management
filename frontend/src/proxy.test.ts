import { describe, expect, it } from 'vitest';
import { config } from './proxy';

/**
 * The matcher decides which URLs get the Content-Security-Policy, so a mistake
 * is a page served without one. Next compiles the `source` itself; anchoring
 * the same expression here is faithful for this pattern, which uses only a
 * negative lookahead.
 */
const rule = config.matcher[0];
if (rule === undefined) {
  throw new Error('proxy.ts declares no matcher');
}
const matcher = new RegExp(`^${rule.source}$`);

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
