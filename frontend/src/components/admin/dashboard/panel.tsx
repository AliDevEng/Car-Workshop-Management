import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconTile, type Accent } from '@/components/admin/accent';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * A row in any of the panels: one record, one link, at least 44 px high.
 *
 * Not prefetched. Every prefetch of an admin page is a session check against
 * the API, which allows 300 calls a minute from the whole workshop's address,
 * and a full day has some thirty rows of which one is opened.
 */
export function PanelRow({
  href,
  className,
  children,
}: {
  readonly href: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(
        'grid min-h-14 items-center gap-3 rounded-sharp border border-border px-3 py-2 hover:bg-accent focus-visible:bg-accent',
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** The way from a short list to the whole of it. */
export function PanelLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}) {
  return (
    <Button asChild variant="link" size="lg" className="self-start px-0">
      <Link href={href} prefetch={false}>
        {children}
      </Link>
    </Button>
  );
}

/**
 * A white work panel: the surfaces the day is actually read and worked in.
 *
 * Depth comes from the pale canvas underneath rather than from a border on
 * every edge (ADMIN_PANEL_REDESIGN.md §10.3), so the panels group content
 * without the "everything is a card of equal weight" flatness of the previous
 * layout (R10).
 */
export function Panel({
  title,
  description,
  icon,
  accent,
  action,
  children,
  className,
}: {
  readonly title: string;
  readonly description?: string;
  readonly icon: LucideIcon;
  readonly accent: Accent;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-soft bg-card p-4 shadow-sm ring-1 ring-border sm:p-5',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <IconTile icon={icon} accent={accent} />
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-base leading-snug font-medium">
            {title}
          </h2>
          {description === undefined ? null : (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action === undefined ? null : <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function RowSkeleton({ rows = 3 }: { readonly rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Laddar"
      className="flex flex-col gap-3 py-1"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="grid min-h-11 grid-cols-[1fr_80px] gap-3">
          <div className="flex flex-col justify-center gap-2">
            <Skeleton className="h-4 w-3/4 rounded-sharp" />
            <Skeleton className="h-3 w-1/2 rounded-sharp" />
          </div>
          <Skeleton className="h-7 w-full self-center rounded-sharp" />
        </div>
      ))}
    </div>
  );
}
