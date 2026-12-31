import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';

export interface SummaryItem {
  readonly label: string;
  readonly value: ReactNode;
}

/** What is asked for most often about a record, before anything else on the
 * page and without a field to click in by mistake. */
export function RecordSummary({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly SummaryItem[];
}) {
  return (
    <Card role="region" aria-label={label} className="rounded-soft">
      <CardContent>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="flex min-h-11 min-w-0 flex-col items-start justify-center text-sm break-words [&_a]:min-h-11">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Said in the place of a value there is none of. */
export function NoValue({ children }: { readonly children: string }) {
  return <span className="text-muted-foreground">{children}</span>;
}
