import { getService } from './services';

const SERVICE_DETAIL_PATH = /^\/tjanster\/([^/]+)\/?$/;

/**
 * True for `/tjanster/<slug>` when no such service exists.
 *
 * The service page used to get its real 404 from `dynamicParams = false`: the
 * router refused an unknown slug before rendering began. Rendering every route
 * per request (so the page CSP can carry a nonce, H3.1) turns that off, and a
 * `notFound()` thrown inside the page then arrives after `loading.tsx` has
 * already streamed a `200` — a soft 404 that search engines index. `proxy.ts`
 * runs before routing and streaming, so it asks this and answers `404` itself.
 */
export function isUnknownServicePath(pathname: string): boolean {
  const slug = SERVICE_DETAIL_PATH.exec(pathname)?.[1];
  if (slug === undefined) {
    return false;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // A malformed escape such as `%E0%A4%A` is not any service's slug.
    return true;
  }
  return getService(decoded) === undefined;
}
