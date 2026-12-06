/**
 * Shown between the header and footer while a public page is being fetched.
 * The header and footer stay put, so the visitor sees the site respond at
 * once. The visuals hold back for 150 ms in CSS: a fast page never flashes
 * a loader.
 */
export default function PublicLoading() {
  return (
    <main
      id="main-content"
      className="route-loader"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="site-container route-loader-inner">
        <div role="status" className="route-loader-core">
          <span aria-hidden="true" className="route-loader-ring">
            <span className="route-loader-dot" />
          </span>
          <span className="route-loader-label">Laddar sidan</span>
        </div>
        <div aria-hidden="true" className="route-loader-skeleton">
          <span className="skeleton-line skeleton-eyebrow" />
          <span className="skeleton-line skeleton-title" />
          <span className="skeleton-line skeleton-title skeleton-title-short" />
          <span className="skeleton-line skeleton-lead" />
          <span className="skeleton-line skeleton-lead skeleton-lead-short" />
        </div>
      </div>
    </main>
  );
}
