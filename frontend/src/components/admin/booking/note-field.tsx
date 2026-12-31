'use client';

import { Textarea } from '@/components/ui/textarea';

export function NoteField({
  id,
  value,
  onChange,
  placeholder = 'Syns bara internt.',
  problem,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly problem?: string | undefined;
}) {
  const problemId = `${id}-problem`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Anteckning{' '}
        <span className="font-normal text-muted-foreground">(valfritt)</span>
      </label>
      <Textarea
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={problem === undefined ? undefined : true}
        aria-describedby={problem === undefined ? undefined : problemId}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
      {problem === undefined ? null : (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
