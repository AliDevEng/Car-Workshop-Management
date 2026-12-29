import { z } from 'zod';

/**
 * Zod without code generation, in browsers only (H3.1).
 *
 * Zod 4 builds a specialised parser for every object schema with
 * `new Function(...)`, after first probing whether the runtime allows it. In a
 * browser under the page Content-Security-Policy (PROJECT_SPEC.md §5.4) that
 * probe is a blocked `eval`: Zod catches it and falls back to the ordinary
 * parser, so nothing breaks — but the browser reports a violation on every
 * page load, which buries a real one and would flood any report endpoint we
 * ever add. `'unsafe-eval'` is not an answer; it is the one thing the policy
 * exists to withhold from injected code.
 *
 * `jitless` skips the probe. It has to be set before the first object schema is
 * *constructed* — Zod reads it then, not at parse time — which is why
 * `index.ts` imports this module first.
 *
 * The backend keeps the fast path: there is no page policy on a server, and
 * validation is on its hot path. A browser is recognised by `document`, which
 * neither Node nor the server render of a client component defines.
 */
export function disableZodJitInBrowsers(
  environment: object = globalThis,
): void {
  if ('document' in environment) {
    z.config({ jitless: true });
  }
}

disableZodJitInBrowsers();
