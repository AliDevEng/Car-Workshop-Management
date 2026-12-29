import { type NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from 'shared';
import { isUnknownServicePath } from '@/lib/public/service-paths';
import { buildContentSecurityPolicy, generateNonce } from '@/lib/security/csp';

const LOGIN_PATH = '/admin/logga-in';

/**
 * Runs on every document request, for three unrelated jobs:
 *
 * 1. Send an `/admin` visitor with no session cookie to the login page. This
 *    is a convenience, not the gate — the authenticated layout verifies the
 *    session against the backend.
 * 2. Attach the page Content-Security-Policy with a per-request nonce
 *    (PROJECT_SPEC.md §5.4, H3.1). The policy goes on the *request* too,
 *    because that is where Next.js reads the nonce from to stamp it onto its
 *    own scripts and styles during rendering.
 * 3. Answer an unknown `/tjanster/<slug>` with a real 404 (see
 *    `isUnknownServicePath` for why the router can no longer do it).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith('/admin') &&
    !pathname.startsWith(LOGIN_PATH) &&
    !request.cookies.has(SESSION_COOKIE_NAME)
  ) {
    const url = request.nextUrl.clone();
    url.pathname = LOGIN_PATH;
    url.search = '';
    url.searchParams.set('returnTo', `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  const nonce = generateNonce();
  const policy = buildContentSecurityPolicy({
    nonce,
    isDevelopment: process.env.NODE_ENV === 'development',
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);

  // Both branches carry the nonce: the 404 page is rendered like any other
  // and its scripts are blocked without it. A rewrite to a path no route owns
  // makes Next render its not-found page with a 404 status.
  const init = { request: { headers: requestHeaders } };
  const response = isUnknownServicePath(pathname)
    ? NextResponse.rewrite(new URL('/not-found-service', request.url), init)
    : NextResponse.next(init);
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

/**
 * Everything is covered except what is never an HTML document: the API (Caddy
 * owns `/api/*`), Next's static and image routes, and `public/images`.
 *
 * Deliberately **not** a blanket "has a file extension" exclusion, which Next's
 * own guide uses: `/admin/anything.png` is not a file, it is the admin
 * catch-all route, and it would render a page with no policy. Excluding only
 * paths that really are assets leaves no URL that returns HTML unprotected.
 *
 * Prefetches are **not** skipped, although Next's guide suggests it. The
 * skip is keyed on request headers the client chooses: measured against a
 * production build, `GET /` with `Purpose: prefetch` came back as a full HTML
 * document with no policy at all, and with `next-router-prefetch: 1` Next
 * stamped whatever `x-nonce` the client sent onto every script. Running the
 * proxy on them costs one nonce per request; skipping it is a way around the
 * policy.
 */
export const config = {
  // A literal, not a constant: Next reads `config` statically at build.
  matcher: ['/((?!api(?:/|$)|_next/static|_next/image|images/).*)'],
};
