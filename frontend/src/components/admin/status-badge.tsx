import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleXIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  STATUS_PRESENTATION,
  type IconName,
  type StatusDescriptor,
} from './status';

const ICONS: Readonly<Record<IconName, LucideIcon>> = {
  'circle-dashed': CircleDashedIcon,
  'circle-dot': CircleDotIcon,
  'triangle-alert': TriangleAlertIcon,
  'circle-x': CircleXIcon,
  'circle-check': CircleCheckIcon,
};

/**
 * A status, rendered the same way everywhere (F1.4.3).
 *
 * Takes a {@link StatusDescriptor} rather than a raw enum value, so the
 * mapping from domain status to colour happens in `status.ts` and cannot be
 * re-decided here. Colour, text and icon together — never colour alone.
 *
 * `compact` drops the *visible* text where a column cannot afford it — the
 * work-order list, which has to fit a date and a mechanic beside it (owner's
 * decision, 2026-12-21). It is still not colour alone: each meaning has its
 * own icon *shape* (`STATUS_PRESENTATION`), the label stays in the
 * accessibility tree and `title` surfaces it on hover and long-press. Used
 * only where the full badge is one tap away on the row's own page.
 */
export function StatusBadge({
  status,
  className,
  compact = false,
}: {
  readonly status: StatusDescriptor;
  readonly className?: string;
  readonly compact?: boolean;
}) {
  const { tone, icon } = STATUS_PRESENTATION[status.meaning];
  const Icon = ICONS[icon];

  if (compact) {
    return (
      <Badge
        tone={tone}
        title={status.label}
        className={cn('px-1.5 py-1.5', className)}
      >
        <Icon aria-hidden="true" />
        <span className="sr-only">{status.label}</span>
      </Badge>
    );
  }

  return (
    <Badge tone={tone} className={cn('gap-1.5', className)}>
      <Icon aria-hidden="true" />
      {status.label}
    </Badge>
  );
}
