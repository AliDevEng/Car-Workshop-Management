'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { addStockholmDays, type UserSummary } from 'shared';
import { SegmentedControl } from '@/components/admin/segmented-control';
import { DatePicker } from '@/components/form/date-picker';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CALENDAR_VIEWS, type CalendarView } from '@/lib/admin/admin-urls';

const VIEW_LABELS: Readonly<Record<CalendarView, string>> = {
  dag: 'Dag',
  vecka: 'Vecka',
  lista: 'Lista',
};

const EVERYONE = 'ALL';

/** How far one step moves, and what the step is called. */
const STEPS: Readonly<
  Record<CalendarView, { days: number; back: string; forward: string }>
> = {
  dag: { days: 1, back: 'Föregående dag', forward: 'Nästa dag' },
  vecka: { days: 7, back: 'Föregående vecka', forward: 'Nästa vecka' },
  lista: { days: 7, back: 'Sju dagar bakåt', forward: 'Sju dagar framåt' },
};

export function CalendarToolbar({
  view,
  onViewChange,
  date,
  today,
  onDateChange,
  mechanics,
  mechanicId,
  onMechanicChange,
}: {
  readonly view: CalendarView;
  readonly onViewChange: (view: CalendarView) => void;
  readonly date: string;
  readonly today: string;
  readonly onDateChange: (date: string) => void;
  readonly mechanics: readonly UserSummary[];
  readonly mechanicId: string | null;
  readonly onMechanicChange: (mechanicId: string | null) => void;
}) {
  const step = STEPS[view];

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-soft border border-border bg-card/45 p-3">
      <div className="max-sm:w-full">
        <SegmentedControl
          label="Visa kalendern som"
          options={CALENDAR_VIEWS}
          labels={VIEW_LABELS}
          value={view}
          onChange={onViewChange}
        />
      </div>

      <div className="flex min-w-0 items-center gap-1 max-sm:w-full">
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label={step.back}
          onClick={() => {
            onDateChange(addStockholmDays(date, -step.days));
          }}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <DatePicker
          value={date}
          aria-label="Gå till datum"
          className="flex-1 sm:w-40"
          onChange={(value) => {
            if (value !== null) {
              onDateChange(value);
            }
          }}
        />
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label={step.forward}
          onClick={() => {
            onDateChange(addStockholmDays(date, step.days));
          }}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={() => {
            onDateChange(today);
          }}
        >
          Idag
        </Button>
      </div>

      <Select
        value={mechanicId ?? EVERYONE}
        onValueChange={(next) => {
          onMechanicChange(next === EVERYONE ? null : next);
        }}
      >
        <SelectTrigger
          aria-label="Filtrera på mekaniker"
          className="w-full sm:ml-auto sm:w-48"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={EVERYONE}>Alla mekaniker</SelectItem>
          {mechanics.map((mechanic) => (
            <SelectItem key={mechanic.id} value={mechanic.id}>
              {mechanic.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
