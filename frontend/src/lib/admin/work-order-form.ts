import {
  createWorkOrderInputSchema,
  noteSchema,
  shortTextSchema,
  type CreateWorkOrderInput,
} from 'shared';
import type { ApiFieldError } from '@/lib/api/field-errors';
import {
  firstProblemIn,
  problemsByPath,
  problemWith,
  withoutEmpty,
  type Problems,
} from './form-problems';

/** A new work order as it is being written (F13.8.3). */
export interface WorkOrderDraft {
  readonly vehicleId: string | null;
  /** Who pays. Usually the owner, and never guessed when there is none. */
  readonly customerId: string | null;
  readonly bookingId: string | null;
  readonly description: string;
  readonly odometerKmIn: number | null;
  /** What is typed is not a reading. It must not be saved as "no reading". */
  readonly isOdometerUnreadable: boolean;
  readonly assignedUserId: string | null;
  readonly note: string;
}

/** In the order they stand in the form, so the first error is the topmost. */
export const WORK_ORDER_FIELDS = [
  'vehicle',
  'customer',
  'description',
  'odometer',
  'note',
] as const;
export type WorkOrderField = (typeof WORK_ORDER_FIELDS)[number];
export type WorkOrderProblems = Problems<WorkOrderField>;

/** Every field that would be refused, by the same schemas the API uses. */
export function workOrderProblems(draft: WorkOrderDraft): WorkOrderProblems {
  return withoutEmpty(WORK_ORDER_FIELDS, {
    vehicle:
      draft.vehicleId === null ? 'Välj vilket fordon det gäller.' : undefined,
    customer:
      draft.vehicleId !== null && draft.customerId === null
        ? 'Välj vilken kund arbetsordern gäller.'
        : undefined,
    description:
      draft.description.trim() === ''
        ? 'Skriv vad som ska göras.'
        : problemWith(shortTextSchema, draft.description),
    odometer: draft.isOdometerUnreadable
      ? 'Rätta mätarställningen, eller töm fältet.'
      : undefined,
    note: problemWith(noteSchema, draft.note),
  });
}

/** Call it when {@link workOrderProblems} finds none. */
export function toCreateWorkOrderInput(
  draft: WorkOrderDraft,
): CreateWorkOrderInput {
  const note = draft.note.trim();
  return createWorkOrderInputSchema.parse({
    vehicleId: draft.vehicleId,
    customerId: draft.customerId,
    description: draft.description,
    ...(draft.bookingId === null ? {} : { bookingId: draft.bookingId }),
    ...(draft.odometerKmIn === null
      ? {}
      : { odometerKmIn: draft.odometerKmIn }),
    ...(draft.assignedUserId === null
      ? {}
      : { assignedUserId: draft.assignedUserId }),
    ...(note === '' ? {} : { internalNote: note }),
  });
}

const API_FIELDS: Readonly<Record<string, WorkOrderField>> = {
  vehicleId: 'vehicle',
  customerId: 'customer',
  description: 'description',
  odometerKmIn: 'odometer',
  internalNote: 'note',
};

export function workOrderProblemsFromApi(
  errors: readonly ApiFieldError[],
): WorkOrderProblems {
  return problemsByPath(API_FIELDS, errors);
}

export function firstWorkOrderProblem(
  problems: WorkOrderProblems,
): WorkOrderField | null {
  return firstProblemIn(WORK_ORDER_FIELDS, problems);
}
