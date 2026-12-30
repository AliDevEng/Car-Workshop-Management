'use client';

import {
  CarFrontIcon,
  ClipboardListIcon,
  FileTextIcon,
  PackageIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import type { RefObject } from 'react';
import type { SearchResult, SearchResultType } from 'shared';
import { quoteStatus, workOrderStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  searchResultDescription,
  searchResultTitle,
} from '@/lib/admin/search-results';
import { cn } from '@/lib/utils';

const RESULT_ICONS: Readonly<Record<SearchResultType, LucideIcon>> = {
  WORK_ORDER: ClipboardListIcon,
  QUOTE: FileTextIcon,
  CUSTOMER: UserRoundIcon,
  VEHICLE: CarFrontIcon,
  ARTICLE: PackageIcon,
};

function ResultStatus({ result }: { readonly result: SearchResult }) {
  switch (result.type) {
    case 'WORK_ORDER':
      return <StatusBadge status={workOrderStatus(result.status)} />;
    case 'QUOTE':
      return <StatusBadge status={quoteStatus(result.status)} />;
    default:
      return null;
  }
}

export function SearchResultGroup({
  title,
  results,
  onOpen,
  buttonRefs,
  offset = 0,
  showStatus = true,
}: {
  readonly title: string;
  readonly results: readonly SearchResult[];
  readonly onOpen: (result: SearchResult) => void;
  readonly buttonRefs: RefObject<(HTMLButtonElement | null)[]>;
  readonly offset?: number;
  /** Off for remembered results: the stored status may be out of date. */
  readonly showStatus?: boolean;
}) {
  return (
    <section className="py-2">
      <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">
        {title}
      </h2>
      <div className="flex flex-col gap-1">
        {results.map((result, index) => {
          const Icon = RESULT_ICONS[result.type];
          return (
            <button
              key={`${result.type}:${result.id}`}
              ref={(node) => {
                buttonRefs.current[offset + index] = node;
              }}
              type="button"
              className={cn(
                'grid min-h-11 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3 rounded-sharp px-2 py-2 text-left',
                'hover:bg-accent focus-visible:bg-accent',
              )}
              onClick={() => {
                onOpen(result);
              }}
            >
              <Icon
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {searchResultTitle(result)}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {searchResultDescription(result)}
                </span>
              </span>
              {showStatus ? <ResultStatus result={result} /> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
