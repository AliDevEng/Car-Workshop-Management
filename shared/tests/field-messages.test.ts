import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKSHOP_DETAILS,
  isoDateSchema,
  noteSchema,
  shortTextSchema,
  specialDaySchema,
  updateSettingsInputSchema,
} from '../src/index.js';

/** Every message below is shown to a person, in the form or from the API. */
function messages(
  schema: {
    safeParse: (value: unknown) => {
      error?: { issues: readonly { message: string }[] } | undefined;
    };
  },
  value: unknown,
): string[] {
  return (schema.safeParse(value).error?.issues ?? []).map(
    (issue) => issue.message,
  );
}

const details = (override: Record<string, unknown>) => ({
  workshop: { ...DEFAULT_WORKSHOP_DETAILS, ...override },
});

describe('field messages are Swedish and name the field', () => {
  it.each([
    ['a missing date', isoDateSchema, '', 'Ange ett datum.'],
    ['no date at all', isoDateSchema, undefined, 'Ange ett datum.'],
    [
      'an impossible date',
      isoDateSchema,
      '2026-02-30',
      'Ange ett giltigt datum.',
    ],
    ['an empty text', shortTextSchema, '  ', 'Fältet får inte vara tomt.'],
    [
      'a long text',
      shortTextSchema,
      'a'.repeat(501),
      'Texten är för lång. Högst 500 tecken.',
    ],
    [
      'a long note',
      noteSchema,
      'a'.repeat(4001),
      'Texten är för lång. Högst 4000 tecken.',
    ],
    [
      'a special day without a date',
      specialDaySchema,
      { date: '', name: 'Julafton', opensAt: null, closesAt: null },
      'Ange ett datum.',
    ],
  ])('%s', (_label, schema, value, expected) => {
    expect(messages(schema, value)).toEqual([expected]);
  });

  it.each([
    ['address', '', 'Gatuadressen får inte vara tom.'],
    ['city', ' ', 'Orten får inte vara tom.'],
    ['city', 'a'.repeat(201), 'Orten är för lång.'],
    ['phone', '', 'Telefonnumret får inte vara tomt.'],
    ['name', '', 'Namnet får inte vara tomt.'],
    ['email', `${'a'.repeat(320)}@x.se`, 'E-postadressen är för lång.'],
  ])('company details: %s "%s"', (field, value, expected) => {
    expect(
      messages(updateSettingsInputSchema, details({ [field]: value })),
    ).toContain(expected);
    expect(
      messages(updateSettingsInputSchema, details({ [field]: value })).join(),
    ).not.toMatch(/Too |Invalid|expected/);
  });
});
