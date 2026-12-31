import { Button } from '@/components/ui/button';

/** A choice between a few ways of showing the same thing. */
export function SegmentedControl<Option extends string>({
  label,
  options,
  labels,
  value,
  onChange,
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly labels: Readonly<Record<Option, string>>;
  readonly value: Option;
  readonly onChange: (option: Option) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 rounded-soft bg-muted p-1 sm:w-fit"
    >
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          size="lg"
          className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-2"
          variant={option === value ? 'secondary' : 'ghost'}
          aria-pressed={option === value}
          onClick={() => {
            onChange(option);
          }}
        >
          {labels[option]}
        </Button>
      ))}
    </div>
  );
}
