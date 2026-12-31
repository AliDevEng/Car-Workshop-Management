import type { ReactNode } from 'react';

export interface Detail {
  readonly label: string;
  readonly value: ReactNode;
}

/** What is already known, as pairs. A pair without a value is left out. */
export function DetailsList({
  details,
}: {
  readonly details: readonly Detail[];
}) {
  return (
    <dl className="grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {details
        .filter(({ value }) => value !== null)
        .map(({ label, value }) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Opens the dialler. A comfortable target on a phone, plain text in a row. */
export function PhoneLink({ phone }: { readonly phone: string }) {
  return (
    <a
      href={`tel:${phone.replaceAll(/[^\d+]/g, '')}`}
      className="inline-flex items-center text-link tabular-nums underline underline-offset-4 pointer-coarse:min-h-11"
    >
      {phone}
    </a>
  );
}
