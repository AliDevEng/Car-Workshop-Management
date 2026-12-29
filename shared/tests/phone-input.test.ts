import { describe, expect, it } from 'vitest';
import {
  createCustomerInputSchema,
  customerSummarySchema,
  DEFAULT_WORKSHOP_DETAILS,
  phoneInputSchema,
  publicWorkshopInfoSchema,
  DEFAULT_OPENING_HOURS,
  updateSettingsInputSchema,
} from '../src/index.js';

describe('a telephone number someone enters', () => {
  it.each(['++++++', '------', '(((  )))', '+46 -- 12'])(
    'needs enough digits to be dialled: %s',
    (phone) => {
      expect(phoneInputSchema.safeParse(phone).error?.issues[0]?.message).toBe(
        'Telefonnumret måste innehålla minst 6 siffror.',
      );
      expect(
        createCustomerInputSchema.safeParse({
          type: 'PRIVATE',
          name: 'Test',
          phone,
        }).success,
      ).toBe(false);
      for (const field of ['phone', 'secondaryPhone']) {
        expect(
          updateSettingsInputSchema.safeParse({
            workshop: { ...DEFAULT_WORKSHOP_DETAILS, [field]: phone },
          }).success,
        ).toBe(false);
      }
    },
  );

  it.each(['070-123 45 67', '+46 765 79 54 90', '08-55 66 77 88', '112 112'])(
    'accepts %s',
    (phone) => {
      expect(phoneInputSchema.parse(phone)).toBe(phone);
    },
  );

  it('is still readable when it was saved before the rule', () => {
    expect(
      customerSummarySchema.safeParse({
        id: 'c1',
        type: 'PRIVATE',
        name: 'Test',
        phone: '------',
      }).success,
    ).toBe(true);
    expect(
      publicWorkshopInfoSchema.safeParse({
        workshop: { ...DEFAULT_WORKSHOP_DETAILS, phone: '++++++' },
        openingHours: DEFAULT_OPENING_HOURS,
        specialDays: [],
      }).success,
    ).toBe(true);
  });
});
