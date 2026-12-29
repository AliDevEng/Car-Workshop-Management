/**
 * The page's CSP nonce, for client components that render their own `<style>`
 * element (PROJECT_SPEC.md §5.4, H3.1).
 *
 * The root layout publishes the per-request nonce as `self.__webpack_nonce__`
 * before any chunk runs (`app/layout.tsx`). Libraries that know about nonces
 * either read that global themselves (`react-remove-scroll`) or take a `nonce`
 * prop (Radix `Select.Viewport`); this is for the second kind. Without it the
 * element is blocked, and what it styled — for Radix, hiding the viewport's
 * scrollbar — silently stops applying. Found by recording violations through
 * the quote flow in `e2e/quotes-and-protocols.spec.ts`.
 *
 * `undefined` on the server and wherever no policy is in force, which is
 * exactly when no nonce is needed.
 */
export function readPageNonce(scope: object = globalThis): string | undefined {
  const value: unknown = Reflect.get(scope, '__webpack_nonce__');
  return typeof value === 'string' && value !== '' ? value : undefined;
}
