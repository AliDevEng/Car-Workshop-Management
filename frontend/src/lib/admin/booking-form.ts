import {
  createBookingInputSchema,
  emailSchema,
  nameSchema,
  phoneInputSchema,
  registrationNumberInputSchema,
  type CreateBookingInput,
} from 'shared';
import type { z } from 'zod';
import type { ApiFieldError } from '@/lib/api/field-errors';
import { slotInstants, slotProblem, type SlotDraft } from './booking-slot';

/** The telephone booking as it is being written (F13.6.3). */
export interface BookingDraft {
  readonly customer:
    | { readonly mode: 'NEW'; readonly name: string; readonly phone: string }
    | { readonly mode: 'EXISTING'; readonly customerId: string | null };
  readonly slot: SlotDraft;
  readonly vehicle:
    | { readonly mode: 'NONE' }
    | { readonly mode: 'EXISTING'; readonly vehicleId: string | null }
    | {
        readonly mode: 'NEW';
        readonly registrationNumber: string;
        readonly make: string | undefined;
        readonly model: string | undefined;
        readonly modelYear: string;
      };
  readonly email: string;
  readonly note: string;
}

/** In the order they stand in the form, so the first error is the topmost. */
export const BOOKING_FIELDS = [
  'name',
  'phone',
  'customer',
  'date',
  'regnr',
  'model-year',
  'vehicle',
  'email',
] as const;
export type BookingField = (typeof BOOKING_FIELDS)[number];
export type BookingProblems = Partial<Record<BookingField, string>>;

const MODEL_YEAR_MIN = 1900;
const MODEL_YEAR_MAX = 2100;

/**
 * `undefined` when it is not a usable year. Not `Number.parseInt`, which reads
 * `2014abc` as 2014 and so stores a year nobody typed.
 */
function parseModelYear(value: string): number | undefined {
  const year = /^\d{4}$/.test(value) ? Number(value) : Number.NaN;
  return year >= MODEL_YEAR_MIN && year <= MODEL_YEAR_MAX ? year : undefined;
}

function problemWith(schema: z.ZodType, value: unknown): string | undefined {
  const parsed = schema.safeParse(value);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

/** Every field that would be refused, by the same schemas the API uses. */
export function bookingProblems(
  { customer, slot, vehicle, email }: BookingDraft,
  now: Date,
): BookingProblems {
  const found: Record<BookingField, string | undefined> = {
    name:
      customer.mode === 'NEW'
        ? customer.name.trim() === ''
          ? 'Ange kundens namn.'
          : problemWith(nameSchema, customer.name)
        : undefined,
    phone:
      customer.mode === 'NEW'
        ? customer.phone.trim() === ''
          ? 'Ange kundens telefonnummer.'
          : problemWith(phoneInputSchema, customer.phone)
        : undefined,
    customer:
      customer.mode === 'EXISTING' && customer.customerId === null
        ? 'Välj en kund i listan, eller skriv in en ny.'
        : undefined,
    date: slotProblem(slot, now) ?? undefined,
    regnr:
      vehicle.mode !== 'NEW'
        ? undefined
        : vehicle.registrationNumber.trim() === ''
          ? 'Ange registreringsnumret, eller ta bort fordonet.'
          : problemWith(
              registrationNumberInputSchema,
              vehicle.registrationNumber,
            ),
    'model-year':
      vehicle.mode === 'NEW' &&
      vehicle.modelYear.trim() !== '' &&
      parseModelYear(vehicle.modelYear.trim()) === undefined
        ? `Ange årsmodellen med fyra siffror, mellan ${String(MODEL_YEAR_MIN)} och ${String(MODEL_YEAR_MAX)}.`
        : undefined,
    vehicle:
      vehicle.mode === 'EXISTING' && vehicle.vehicleId === null
        ? 'Välj ett fordon i listan, eller ta bort fordonet.'
        : undefined,
    email:
      customer.mode === 'NEW' && email.trim() !== ''
        ? problemWith(emailSchema, email.trim())
        : undefined,
  };
  return withoutEmpty(found);
}

function withoutEmpty(
  found: Record<BookingField, string | undefined>,
): BookingProblems {
  const problems: BookingProblems = {};
  for (const field of BOOKING_FIELDS) {
    const message = found[field];
    if (message !== undefined) {
      problems[field] = message;
    }
  }
  return problems;
}

/** Call it when {@link bookingProblems} finds none. */
export function toCreateBookingInput(draft: BookingDraft): CreateBookingInput {
  const { customer, slot, vehicle } = draft;
  const instants = slotInstants(slot);
  const email = draft.email.trim();
  const note = draft.note.trim();
  const modelYear =
    vehicle.mode === 'NEW'
      ? parseModelYear(vehicle.modelYear.trim())
      : undefined;

  return createBookingInputSchema.parse({
    startsAt: instants?.startsAt.toISOString(),
    endsAt: instants?.endsAt.toISOString(),
    ...(slot.assignedUserId === null
      ? {}
      : { assignedUserId: slot.assignedUserId }),
    customer:
      customer.mode === 'EXISTING'
        ? customer
        : {
            mode: 'NEW',
            name: customer.name.trim(),
            phone: customer.phone.trim(),
            ...(email === '' ? {} : { email }),
          },
    vehicle:
      vehicle.mode !== 'NEW'
        ? vehicle
        : {
            mode: 'NEW',
            registrationNumber: vehicle.registrationNumber,
            // A model without a make would be stored under "Okänt fabrikat".
            ...(vehicle.make === undefined
              ? {}
              : {
                  make: vehicle.make,
                  ...(vehicle.model === undefined
                    ? {}
                    : { model: vehicle.model }),
                }),
            ...(modelYear === undefined ? {} : { modelYear }),
          },
    ...(note === '' ? {} : { note }),
  });
}

const API_FIELDS: Readonly<Record<string, BookingField>> = {
  startsAt: 'date',
  endsAt: 'date',
  'customer.name': 'name',
  'customer.phone': 'phone',
  'customer.email': 'email',
  'customer.customerId': 'customer',
  'vehicle.registrationNumber': 'regnr',
  'vehicle.modelYear': 'model-year',
  'vehicle.vehicleId': 'vehicle',
};

/** The API's refusal, put on the fields it is about. */
export function problemsFromApi(
  errors: readonly ApiFieldError[],
): BookingProblems {
  const problems: BookingProblems = {};
  for (const { path, message } of errors) {
    const field = API_FIELDS[path];
    if (field !== undefined) {
      problems[field] ??= message;
    }
  }
  return problems;
}

export function firstProblem(problems: BookingProblems): BookingField | null {
  return BOOKING_FIELDS.find((field) => problems[field] !== undefined) ?? null;
}
