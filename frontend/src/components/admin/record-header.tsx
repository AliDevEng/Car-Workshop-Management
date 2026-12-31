import { ChevronLeftIcon } from 'lucide-react';
import Link from 'next/link';
import type { ComponentProps, ReactNode, RefObject } from 'react';
import { cn } from '@/lib/utils';

/** The way out of a record, to the list it is in. */
export function BackLink({
  label,
  ...link
}: Omit<ComponentProps<typeof Link>, 'aria-label' | 'children'> & {
  readonly label: string;
}) {
  return (
    <Link
      {...link}
      aria-label={label}
      className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-sharp hover:bg-accent"
    >
      <ChevronLeftIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}

/**
 * Which record this is, whether it is saved and what to do next — in sight
 * however far down somebody has scrolled (ADMIN_PANEL_REDESIGN.md §8.2).
 *
 * One row, two on a phone. Everything that is only read once is below it and
 * scrolls away.
 */
export function RecordHeader({
  title,
  headingRef,
  back,
  saveStatus,
  badge,
  actions,
}: {
  readonly title: string;
  /** Takes focus when the control that had it is gone. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly back: ReactNode;
  /** Absent where there is nothing to save. */
  readonly saveStatus: ReactNode;
  readonly badge?: ReactNode;
  readonly actions: ReactNode;
}) {
  return (
    // The negative margins are `<main>`'s own padding (`admin-shell.tsx`), so
    // that nothing shows beside or above the header. So is the negative offset:
    // sticking is measured from inside the padding.
    <header className="sticky -top-5 z-20 -mx-4 -mt-5 flex flex-wrap items-center gap-x-3 border-b border-border bg-background px-4 py-2 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
      {back}
      <div className="min-w-0 flex-1 md:max-w-md md:flex-initial">
        <h1
          ref={headingRef}
          tabIndex={-1}
          title={title}
          className="truncate font-heading text-lg leading-6 font-semibold outline-none"
        >
          {title}
        </h1>
        {saveStatus}
      </div>
      {badge}
      <div className="flex min-h-11 flex-wrap items-center justify-end gap-2 max-md:w-full md:ml-auto">
        {actions}
      </div>
    </header>
  );
}

/** For the page below the header: what focus scrolls to must not end up
 * behind it. */
export const BELOW_RECORD_HEADER =
  '[&_:is(a,button,input,textarea)]:scroll-mt-32';

/** A button in the header. Two of them and the menu fit on a phone. */
export function headerButton(className?: string): string {
  return cn(
    'text-sm max-md:flex-1 max-sm:px-3 max-sm:[&_svg]:hidden',
    className,
  );
}
