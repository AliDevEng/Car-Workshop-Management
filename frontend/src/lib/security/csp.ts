/**
 * The page Content-Security-Policy (PROJECT_SPEC.md §5.4, H3.1).
 *
 * This is the policy that protects people. A CSP on the API's JSON responses
 * restricts nothing, because a JSON body has no scripts; the one that matters
 * is on the HTML documents, and Next.js serves those. `proxy.ts` calls this
 * once per document request with a fresh nonce.
 *
 * Pure on purpose: no `process.env`, no clock, no `Math.random`. The caller
 * passes the nonce and whether this is development, so every directive can be
 * asserted in a unit test without a browser.
 *
 * Why each choice:
 *
 * - `script-src 'self' 'nonce-…' 'strict-dynamic'` — Next's bootstrap and
 *   chunk scripts carry the nonce; `strict-dynamic` lets those scripts load
 *   their own chunks without listing hosts. No `'unsafe-inline'`, so an
 *   injected `<script>` has no nonce and does not run. Browsers that do not
 *   understand `strict-dynamic` fall back to `'self'`.
 * - `style-src 'self' 'nonce-…'` plus `style-src-attr 'unsafe-inline'` —
 *   React serialises `style={{…}}` as a `style="…"` attribute in server-
 *   rendered HTML, and a nonce cannot be attached to an attribute. Allowing
 *   inline style *attributes* is the narrow exception; style *elements* still
 *   need the nonce. An attribute cannot execute script.
 * - Sonner (the toast library) writes one `<style>` element at import time and
 *   has no nonce option, so that exact text is allowed by hash instead of
 *   widening `style-src` to `'unsafe-inline'`. See `RUNTIME_STYLE_HASHES`.
 * - `connect-src 'self'` — the browser only ever calls the relative `/api`
 *   (§2.3). If this blocks something, a request is going somewhere it
 *   should not.
 * - `frame-src 'self' blob:` — the PDF preview frames a `blob:` URL it fetched
 *   itself (`lib/api/documents.ts`). Nothing external is framed.
 * - `frame-ancestors 'none'` — nobody may frame this site; the modern form of
 *   the `X-Frame-Options: DENY` Caddy also sends.
 * - No `upgrade-insecure-requests`: Caddy sends HSTS in production, and the
 *   directive would break `next start` over plain `http://localhost`, which is
 *   how the policy is verified against a production build.
 */

/** Sonner's stylesheet, as `sonner@2.0.8` injects it (`__insertCSS`). */
const SONNER_STYLE_HASH =
  "'sha256-StEaX+se6YS7pqjzrzMIA0KaX9zF/8zAhvQXZAe5epY='";

/**
 * SHA-256 of the empty string. Sonner appends its `<style>` to `<head>`
 * *before* it appends the text, and Chrome checks the element at insertion —
 * when it is still empty — and reports a violation for it. Measured in a
 * production build: the report carries an empty `sample`, the stylesheet then
 * applies (97 rules) because the later text matches the hash above, and
 * nothing is lost but a console error on every admin page. An empty
 * stylesheet cannot style anything, so allowing it widens nothing.
 */
const EMPTY_STYLE_HASH =
  "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='";

/**
 * Style text that third-party code injects at runtime without a nonce, allowed
 * by hash: a hash admits that exact text and nothing else.
 *
 * `csp.test.ts` captures what Sonner actually injects and fails when it no
 * longer matches, so a Sonner upgrade cannot silently drop its styling in
 * production: regenerate the hash from the test's failure message.
 */
export const RUNTIME_STYLE_HASHES: readonly string[] = [
  SONNER_STYLE_HASH,
  EMPTY_STYLE_HASH,
];

export interface CspOptions {
  /** Fresh for every request. Reusing one defeats the point of a nonce. */
  readonly nonce: string;
  /**
   * Development needs `'unsafe-eval'` (React rebuilds server stack traces in
   * the browser) and inline styles (the dev CSS pipeline injects `<style>`).
   * Production needs neither.
   */
  readonly isDevelopment: boolean;
}

/** 128 bits from the platform CSPRNG, base64. Available in the proxy runtime. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildContentSecurityPolicy({
  nonce,
  isDevelopment,
}: CspOptions): string {
  const nonceSource = `'nonce-${nonce}'`;

  const scriptSources = ["'self'", nonceSource, "'strict-dynamic'"];
  if (isDevelopment) {
    scriptSources.push("'unsafe-eval'");
  }

  // A nonce in the list makes browsers ignore `'unsafe-inline'`, so
  // development lists the latter alone.
  const styleSources = isDevelopment
    ? ["'self'", "'unsafe-inline'"]
    : ["'self'", nonceSource, ...RUNTIME_STYLE_HASHES];

  const directives: readonly (readonly [string, readonly string[]])[] = [
    ['default-src', ["'self'"]],
    ['script-src', scriptSources],
    ['style-src', styleSources],
    ['style-src-attr', ["'unsafe-inline'"]],
    ['img-src', ["'self'", 'blob:', 'data:']],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'"]],
    ['frame-src', ["'self'", 'blob:']],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];

  return directives
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}
