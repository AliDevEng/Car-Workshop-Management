import { Button } from '@/components/ui/button';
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
    <div
      role="group"
      aria-label="Vy"
      className="flex gap-1 rounded-soft bg-muted p-1 sm:w-fit"
    >
      {DASHBOARD_VIEWS.map((option) => (
        <Button
          key={option}
          type="button"
          size="lg"
          className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-2"
          variant={option === view ? 'secondary' : 'ghost'}
          aria-pressed={option === view}
          onClick={() => {
            onChange(option);
          }}
        >
          {VIEW_LABELS[option]}
        </Button>
      ))}
    </div>
  );
}
