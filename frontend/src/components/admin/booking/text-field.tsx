'use client';

import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** A labelled text field with its error beside it and tied to it. */
export function TextField({
  id,
  label,
  problem,
  isOptional = false,
  onValueChange,
  className,
  ...input
}: Omit<ComponentProps<typeof Input>, 'onChange'> & {
  readonly id: string;
  readonly label: string;
  readonly problem?: string | undefined;
  readonly isOptional?: boolean;
  readonly onValueChange: (value: string) => void;
}) {
  const problemId = `${id}-problem`;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {isOptional ? (
          <span className="font-normal text-muted-foreground"> (valfritt)</span>
        ) : null}
      </label>
      <Input
        id={id}
        aria-invalid={problem === undefined ? undefined : true}
        aria-describedby={problem === undefined ? undefined : problemId}
        onChange={(event) => {
          onValueChange(event.currentTarget.value);
        }}
        {...input}
      />
      {problem === undefined ? null : (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
