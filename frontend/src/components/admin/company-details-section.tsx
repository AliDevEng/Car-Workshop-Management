'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  useController,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
} from 'react-hook-form';
import type { z } from 'zod';
import { stockholmDate, WEEKDAY_LABELS, type SettingsResponse } from 'shared';
import { AdminLoader } from '@/components/admin/admin-loader';
import { isConflictError } from '@/components/admin/conflict';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { ErrorState } from '@/components/admin/states';
import { DatePicker } from '@/components/form/date-picker';
import { FormField } from '@/components/form/form-field';
import { TimePicker } from '@/components/form/time-picker';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  changedGroups,
  companyDetailsFormSchema,
  toFormValues,
  type CompanyDetails,
} from '@/lib/admin/company-details';
import { useUnsavedWarning } from '@/lib/admin/use-unsaved-warning';
import { ApiError } from '@/lib/api';
import { useSettings, useUpdateSettings } from '@/lib/api/settings';

type FormInput = z.input<typeof companyDetailsFormSchema>;
type FormControl = Control<FormInput, unknown, CompanyDetails>;

const TEXT_FIELDS = [
  {
    name: 'workshop.name',
    label: 'Företagsnamn',
    description: 'Logotypen är en bild och ändras inte när namnet ändras.',
    type: 'text',
    // Alone on its row: the help text would push its input below a neighbour's.
    className: 'md:col-span-2',
  },
  { name: 'workshop.orgNumber', label: 'Organisationsnummer', type: 'text' },
  { name: 'workshop.email', label: 'E-post', type: 'email' },
  { name: 'workshop.phone', label: 'Telefon', type: 'tel' },
  {
    name: 'workshop.secondaryPhone',
    label: 'Telefon 2 (valfritt)',
    type: 'tel',
  },
  {
    name: 'workshop.address',
    label: 'Gatuadress',
    type: 'text',
    className: 'md:col-span-2',
  },
  { name: 'workshop.postalCode', label: 'Postnummer', type: 'text' },
  { name: 'workshop.city', label: 'Ort', type: 'text' },
] as const;

/** Offered when a closed day is switched to open. */
const DEFAULT_OPENS_AT = '10:00';
const DEFAULT_CLOSES_AT = '13:00';

/**
 * The two times of one day, or `Stängt`, on one row. Closed is stored as both
 * times being `null`, so the checkbox is derived from the values rather than
 * kept beside them.
 *
 * Not two `FormField`s: each stacks a label over its control, and seven days of
 * that is a page of loose words. The pickers carry their names in `aria-label`.
 */
function HoursFields({
  control,
  prefix,
  dayLabel,
}: {
  readonly control: FormControl;
  readonly prefix: `openingHours.${number}` | `specialDays.${number}`;
  readonly dayLabel: string;
}) {
  const errorId = useId();
  const opens = useController({ control, name: `${prefix}.opensAt` });
  const closes = useController({ control, name: `${prefix}.closesAt` });
  const opensAt = opens.field.value;
  const closesAt = closes.field.value;
  const closed = opensAt === null && closesAt === null;
  const error =
    closes.fieldState.error?.message ?? opens.fieldState.error?.message;
  const described =
    error === undefined
      ? {}
      : { 'aria-describedby': errorId, 'aria-invalid': true };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={closed}
            aria-label={`Stängt ${dayLabel}`}
            onChange={(event) => {
              const shut = event.target.checked;
              opens.field.onChange(shut ? null : DEFAULT_OPENS_AT);
              closes.field.onChange(shut ? null : DEFAULT_CLOSES_AT);
            }}
          />
          Stängt
        </label>
        {closed ? null : (
          <div className="flex items-center gap-2">
            <TimePicker
              {...described}
              className="w-28"
              label={`Öppnar ${dayLabel}`}
              value={opensAt ?? ''}
              onChange={opens.field.onChange}
            />
            <span aria-hidden="true">–</span>
            <TimePicker
              {...described}
              className="w-28"
              label={`Stänger ${dayLabel}`}
              value={closesAt ?? ''}
              onChange={closes.field.onChange}
            />
          </div>
        )}
      </div>
      {error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </div>
  );
}

function CompanyDetailsForm({
  settings,
  onReload,
}: {
  readonly settings: SettingsResponse;
  readonly onReload: () => Promise<SettingsResponse | undefined>;
}) {
  const router = useRouter();
  const update = useUpdateSettings();
  // What the form was filled from, held here rather than read from the query:
  // a background refetch must not overwrite what is being typed, or move the
  // version a save is checked against.
  const [baseline, setBaseline] = useState(settings);
  const [conflict, setConflict] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, CompanyDetails>({
    resolver: zodResolver(companyDetailsFormSchema),
    defaultValues: toFormValues(settings),
  });
  const specialDays = useFieldArray({
    control: form.control,
    name: 'specialDays',
  });
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const addButton = useRef<HTMLButtonElement>(null);
  // Where the keyboard goes once the list has been drawn again: into the new
  // row, or to where the removed row was.
  const focusNext = useRef<'new' | number | null>(null);
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    const last = specialDays.fields.length - 1;
    if (next === 'new') {
      rows.current[last]?.querySelector('button')?.focus();
    } else if (next !== null) {
      // The next row's button, else the previous row's, else the add button.
      (
        removeButtons.current[Math.min(next, last)] ?? addButton.current
      )?.focus();
    }
  }, [specialDays.fields]);
  const values = useWatch({ control: form.control });
  const isDirty =
    JSON.stringify(values) !== JSON.stringify(toFormValues(baseline));
  useUnsavedWarning(isDirty);

  const today = stockholmDate(new Date());
  const { isSubmitted } = form.formState;
  const listError =
    form.formState.errors.specialDays?.root?.message ??
    form.formState.errors.specialDays?.message;

  /**
   * Two days can share a date, so correcting or removing one of them has to
   * check the others again. As in the rest of the form that starts with the
   * first save, and a new row without a date is not an error until the next.
   */
  function recheckDates(): void {
    if (!isSubmitted) {
      return;
    }
    const names = form.getValues('specialDays').flatMap((day, index) => {
      const name = `specialDays.${index}.date` as const;
      return day.date !== '' || form.getFieldState(name).error !== undefined
        ? [name]
        : [];
    });
    if (names.length > 0) {
      void form.trigger(names);
    }
  }

  function load(next: SettingsResponse): void {
    setBaseline(next);
    setConflict(null);
    form.reset(toFormValues(next));
  }

  async function save(next: CompanyDetails): Promise<void> {
    const input = changedGroups(
      toFormValues(baseline),
      next,
      baseline.updatedAt,
    );
    if (input === null) {
      // Only something the schema trims away, such as a space, was typed.
      form.reset(toFormValues(baseline));
      return;
    }
    try {
      load(await update.mutateAsync(input));
      notifySuccess('Företagsuppgifterna har sparats.');
      // The navigation rail shows the name and is rendered on the server.
      router.refresh();
    } catch (error) {
      if (isConflictError(error)) {
        setConflict(error.message);
        return;
      }
      notifyError(error);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        void form.handleSubmit(save)(event);
      }}
    >
      <fieldset className="grid gap-4 md:grid-cols-2">
        <legend className="mb-3 font-semibold">Kontaktuppgifter</legend>
        {TEXT_FIELDS.map((item) => (
          <div
            key={item.name}
            {...('className' in item ? { className: item.className } : {})}
          >
            <FormField
              control={form.control}
              name={item.name}
              label={item.label}
              {...('description' in item
                ? { description: item.description }
                : {})}
            >
              {({ field, aria }) => (
                <Input
                  {...aria}
                  {...field}
                  type={item.type}
                  value={field.value ?? ''}
                  onChange={(event) => {
                    // The second number is optional, stored as `null`.
                    field.onChange(
                      item.name === 'workshop.secondaryPhone' &&
                        event.target.value === ''
                        ? null
                        : event.target.value,
                    );
                  }}
                />
              )}
            </FormField>
          </div>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 font-semibold">Öppettider</legend>
        {toFormValues(baseline).openingHours.map(({ weekday }, index) => {
          return (
            <div
              key={weekday}
              role="group"
              aria-label={WEEKDAY_LABELS[weekday]}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-3"
            >
              <span className="w-20 text-sm font-medium">
                {WEEKDAY_LABELS[weekday]}
              </span>
              <HoursFields
                control={form.control}
                prefix={`openingHours.${index}`}
                dayLabel={WEEKDAY_LABELS[weekday].toLowerCase()}
              />
            </div>
          );
        })}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold">Specialdagar</legend>
        <p className="text-sm text-muted-foreground">
          Datum med andra tider än vanligt, till exempel julafton. Kommande
          dagar visas på hemsidan. De spärrar inte bokningar.
        </p>
        {specialDays.fields.length === 0 ? (
          <p className="text-sm">Inga specialdagar är inlagda.</p>
        ) : null}
        {specialDays.fields.map((item, index) => (
          <div
            key={item.id}
            ref={(node) => {
              rows.current[index] = node;
            }}
            role="group"
            aria-label={`Specialdag ${index + 1}`}
            className="grid items-start gap-3 rounded-sharp border border-border p-3 lg:grid-cols-[14rem_1fr_auto_auto]"
          >
            <FormField
              control={form.control}
              name={`specialDays.${index}.date`}
              label="Datum"
            >
              {({ field, aria }) => (
                <>
                  <DatePicker
                    {...aria}
                    aria-label="Datum"
                    value={field.value === '' ? null : field.value}
                    onChange={(date) => {
                      field.onChange(date ?? '');
                      recheckDates();
                    }}
                  />
                  {field.value !== '' && field.value < today ? (
                    <span className="text-xs text-muted-foreground">
                      Passerad, visas inte på hemsidan.
                    </span>
                  ) : null}
                </>
              )}
            </FormField>
            <FormField
              control={form.control}
              name={`specialDays.${index}.name`}
              label="Namn"
            >
              {({ field, aria }) => (
                <Input {...aria} {...field} placeholder="Julafton" />
              )}
            </FormField>
            <div className="lg:pt-7">
              <HoursFields
                control={form.control}
                prefix={`specialDays.${index}`}
                dayLabel={`specialdag ${index + 1}`}
              />
            </div>
            <Button
              ref={(node) => {
                removeButtons.current[index] = node;
              }}
              type="button"
              variant="outline"
              size="sm"
              className="w-fit lg:mt-7 lg:h-11"
              aria-label={`Ta bort specialdag ${index + 1}`}
              onClick={() => {
                focusNext.current = index;
                specialDays.remove(index);
                recheckDates();
              }}
            >
              <Trash2Icon aria-hidden="true" />
              Ta bort
            </Button>
          </div>
        ))}
        {listError === undefined ? null : <FieldError>{listError}</FieldError>}
        <Button
          ref={addButton}
          type="button"
          variant="secondary"
          className="w-fit"
          onClick={() => {
            focusNext.current = 'new';
            specialDays.append(
              { date: '', name: '', opensAt: null, closesAt: null },
              { shouldFocus: false },
            );
          }}
        >
          <PlusIcon aria-hidden="true" />
          Lägg till specialdag
        </Button>
      </fieldset>

      {conflict === null ? null : (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-sharp border border-destructive/40 p-3 text-sm"
        >
          <p>{conflict}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void onReload().then((next) => {
                if (next !== undefined) {
                  load(next);
                }
              });
            }}
          >
            Ladda om
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          disabled={!isDirty}
          isPending={form.formState.isSubmitting}
        >
          Spara ändringar
        </Button>
        <p className="max-w-[60ch] text-sm text-muted-foreground">
          Ändringen syns på hemsidan direkt och på dokument som skapas från och
          med nu. Redan utfärdade dokument ändras inte.
        </p>
      </div>
    </form>
  );
}

/** F11.1 — the company's own details, for administrators (§6.9). */
export function CompanyDetailsSection() {
  const settings = useSettings();

  return (
    <section
      aria-labelledby="company-heading"
      className="flex flex-col gap-4 rounded-soft border border-border bg-card p-4 md:p-5"
    >
      <h2 id="company-heading" className="text-lg font-semibold">
        Företagsuppgifter
      </h2>
      {settings.isPending ? (
        <AdminLoader label="Hämtar företagsuppgifter" className="min-h-64" />
      ) : settings.isError ? (
        <ErrorState
          message="Uppgifterna kunde inte hämtas."
          {...(settings.error instanceof ApiError &&
          settings.error.requestId !== undefined
            ? { requestId: settings.error.requestId }
            : {})}
          onRetry={() => {
            void settings.refetch();
          }}
        />
      ) : (
        <CompanyDetailsForm
          settings={settings.data}
          onReload={async () => (await settings.refetch()).data}
        />
      )}
    </section>
  );
}
