import { z } from 'zod';

const fieldErrorsSchema = z.array(
  z.object({ path: z.string(), message: z.string() }),
);
export type ApiFieldError = z.infer<typeof fieldErrorsSchema>[number];

/** The fields an API refusal names, or none when it names none (§3.7). */
export function readFieldErrors(details: unknown): readonly ApiFieldError[] {
  const parsed = fieldErrorsSchema.safeParse(details);
  return parsed.success ? parsed.data : [];
}
