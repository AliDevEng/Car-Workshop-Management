import type { z } from 'zod';
import type { ApiFieldError } from '@/lib/api/field-errors';

/**
 * What is wrong with a form, by field, for the forms that create something.
 * `fields` is always the order they stand in, so the first is the topmost.
 */
export type Problems<Field extends string> = Partial<Record<Field, string>>;

/** What a `shared` schema says about a value, or nothing when it accepts it. */
export function problemWith(
  schema: z.ZodType,
  value: unknown,
): string | undefined {
  const parsed = schema.safeParse(value);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

export function withoutEmpty<Field extends string>(
  fields: readonly Field[],
  found: Readonly<Record<Field, string | undefined>>,
): Problems<Field> {
  const problems: Problems<Field> = {};
  for (const field of fields) {
    const message = found[field];
    if (message !== undefined) {
      problems[field] = message;
    }
  }
  return problems;
}

export function firstProblemIn<Field extends string>(
  fields: readonly Field[],
  problems: Problems<Field>,
): Field | null {
  return fields.find((field) => problems[field] !== undefined) ?? null;
}

/** The API's refusal, put on the fields it is about. */
export function problemsByPath<Field extends string>(
  paths: Readonly<Record<string, Field>>,
  errors: readonly ApiFieldError[],
): Problems<Field> {
  const problems: Problems<Field> = {};
  for (const { path, message } of errors) {
    const field = paths[path];
    if (field !== undefined) {
      problems[field] ??= message;
    }
  }
  return problems;
}
