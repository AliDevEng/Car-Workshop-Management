/**
 * A centred loading ring for admin surfaces that have nothing to show yet
 * (a route transition, or a section's first fetch). Visuals are in
 * `globals.css` (`.admin-loader*`); they hold back 150 ms so a fast load
 * never flashes. `role="status"` announces the label to screen readers.
 */
export function AdminLoader({
  label = 'Laddar',
  className,
}: {
  readonly label?: string;
  readonly className?: string;
}) {
  return (
    <div
      className={
        className === undefined ? 'admin-loader' : `admin-loader ${className}`
      }
      aria-busy="true"
    >
      <div role="status" className="admin-loader-core">
        <span aria-hidden="true" className="admin-loader-ring">
          <span className="admin-loader-dot" />
        </span>
        <span className="admin-loader-label">{label}</span>
      </div>
    </div>
  );
}
