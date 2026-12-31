import { SegmentedControl } from '@/components/admin/segmented-control';
import { DASHBOARD_VIEWS, type DashboardView } from '@/lib/admin/admin-urls';

const VIEW_LABELS: Readonly<Record<DashboardView, string>> = {
  mina: 'Mina arbeten',
  verkstaden: 'Hela verkstaden',
};

/** Whose work is shown. Both roles may choose either: it is not a permission. */
export function DashboardViewSwitch({
  view,
  onChange,
}: {
  readonly view: DashboardView;
  readonly onChange: (view: DashboardView) => void;
}) {
  return (
    <SegmentedControl
      label="Vy"
      options={DASHBOARD_VIEWS}
      labels={VIEW_LABELS}
      value={view}
      onChange={onChange}
    />
  );
}
