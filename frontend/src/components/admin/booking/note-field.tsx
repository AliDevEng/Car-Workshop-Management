'use client';

import { Textarea } from '@/components/ui/textarea';

export function NoteField({
  id,
  value,
  onChange,
  placeholder = 'Syns bara internt.',
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
}) {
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
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
    </div>
  );
}
