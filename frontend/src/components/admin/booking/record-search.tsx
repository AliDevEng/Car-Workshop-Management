'use client';

import { SearchIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { CustomerListItem, Vehicle } from 'shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebouncedSearch } from '@/lib/admin/use-debounced-search';
import { useCustomers } from '@/lib/api/customers';
import { useVehicles } from '@/lib/api/vehicles';

/** What a form needs to know about a record something is made for. */
export type PickedCustomer = Pick<
  CustomerListItem,
  'id' | 'name' | 'phone' | 'isActive' | 'anonymisedAt'
>;
export type PickedVehicle = Pick<
  Vehicle,
  'id' | 'registrationNumberDisplay' | 'make' | 'model' | 'customerId'
>;

const RESULT_LIMIT = 8;

function ResultList<Row extends { readonly id: string }>({
  query,
  isShown,
  emptyMessage,
  render,
  onPick,
}: {
  readonly query: {
    readonly data?: { readonly data: readonly Row[] } | undefined;
    readonly isError: boolean;
    readonly isPlaceholderData: boolean;
    readonly refetch: () => unknown;
  };
  readonly isShown: boolean;
  readonly emptyMessage: string;
  readonly render: (row: Row) => { title: string; detail: string };
  readonly onPick: (row: Row) => void;
}) {
  if (!isShown) {
    return null;
  }
  if (query.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Sökningen misslyckades.{' '}
        <Button
          type="button"
          variant="link"
          size="lg"
          className="px-0"
          onClick={() => {
            query.refetch();
          }}
        >
          Försök igen
        </Button>
      </p>
    );
  }
  // The hits of the previous search are not an answer to this one.
  if (query.data === undefined || query.isPlaceholderData) {
    return <p className="text-sm text-muted-foreground">Söker…</p>;
  }
  if (query.data.data.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
      {query.data.data.map((row) => {
        const { title, detail } = render(row);
        return (
          <li key={row.id}>
            <button
              type="button"
              className="flex min-h-11 w-full flex-col justify-center rounded-sharp px-2 py-1 text-left hover:bg-accent focus-visible:bg-accent"
              onClick={() => {
                onPick(row);
              }}
            >
              <span className="w-full truncate text-sm font-medium">
                {title}
              </span>
              <span className="w-full truncate text-xs text-muted-foreground tabular-nums">
                {detail}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SearchField({
  id,
  label,
  value,
  onChange,
  problem,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly problem: string | null;
}) {
  const problemId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          value={value}
          aria-label={label}
          placeholder={label}
          autoComplete="off"
          className="pl-9"
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={problem === null ? undefined : problemId}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
        />
      </div>
      {problem === null ? null : (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

export function CustomerSearch({
  id,
  problem = null,
  onPick,
}: {
  readonly id: string;
  readonly problem?: string | null;
  readonly onPick: (customer: PickedCustomer) => void;
}) {
  const [input, query, setInput] = useDebouncedSearch();
  const customers = useCustomers(
    { q: query, limit: RESULT_LIMIT },
    { enabled: query !== '' },
  );
  return (
    <div className="flex flex-col gap-2">
      <SearchField
        id={id}
        label="Sök kund på namn eller telefon"
        value={input}
        onChange={setInput}
        problem={problem}
      />
      <ResultList
        query={customers}
        isShown={query !== ''}
        emptyMessage="Ingen kund matchar sökningen."
        render={(customer) => ({
          title: customer.name,
          detail: customer.isActive
            ? customer.phone
            : `${customer.phone} · Inaktiv`,
        })}
        onPick={onPick}
      />
    </div>
  );
}

/** With a customer chosen, their own cars are offered before anything is typed. */
export function VehicleSearch({
  id,
  problem = null,
  customerId,
  onPick,
}: {
  readonly id: string;
  readonly problem?: string | null;
  readonly customerId: string | null;
  readonly onPick: (vehicle: PickedVehicle) => void;
}) {
  const [input, query, setInput] = useDebouncedSearch();
  const offersOwn = query === '' && customerId !== null;
  const vehicles = useVehicles(
    offersOwn
      ? { customerId, limit: RESULT_LIMIT }
      : { q: query, limit: RESULT_LIMIT },
    { enabled: query !== '' || customerId !== null },
  );
  return (
    <div className="flex flex-col gap-2">
      <SearchField
        id={id}
        label="Sök fordon på registreringsnummer"
        value={input}
        onChange={setInput}
        problem={problem}
      />
      <ResultList
        query={vehicles}
        isShown={query !== '' || offersOwn}
        emptyMessage={
          offersOwn
            ? 'Kunden har inga fordon i registret.'
            : 'Inget fordon matchar sökningen.'
        }
        render={(vehicle) => ({
          title: vehicle.registrationNumberDisplay,
          detail: `${vehicle.make} ${vehicle.model}`,
        })}
        onPick={onPick}
      />
    </div>
  );
}

/** What is worth knowing about a choice, below it. Absent most of the time. */
export function RecordNote({ note }: { readonly note: string | null }) {
  return note === null ? null : (
    <p role="status" className="text-sm text-muted-foreground">
      {note}
    </p>
  );
}

/** Why the form does not start with what was asked for. */
export function LinkProblems({
  problems,
}: {
  readonly problems: readonly string[];
}) {
  return problems.length === 0 ? null : (
    <div role="alert" className="flex flex-col gap-1 text-sm text-destructive">
      {problems.map((problem) => (
        <p key={problem}>{problem}</p>
      ))}
    </div>
  );
}

/** A chosen or matched record, named, with a way to change it. */
export function PickedRecord({
  title,
  detail,
  action,
}: {
  readonly title: string;
  readonly detail: string;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-sharp border border-border bg-card px-3 py-2">
      <span className="min-w-0">
        <span className="block text-sm font-medium break-words">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      {action}
    </div>
  );
}
