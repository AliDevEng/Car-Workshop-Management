import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import {
  addOre,
  calculateLine,
  calculateOresRounding,
  exclToInclOre,
  fromKronor,
  inclToExclOre,
  multiplyOre,
  ore,
  subOre,
  sumLines,
  toKronor,
} from '../src/money.js';

describe('ore / fromKronor / toKronor', () => {
  it('brands a safe integer', () => {
    expect(ore(34_950)).toBe(34_950);
  });

  it('rejects a non-integer', () => {
    expect(() => ore(10.5)).toThrow(RangeError);
  });

  it('converts kronor with decimals to öre', () => {
    expect(fromKronor(349.5)).toBe(34_950);
    expect(toKronor(ore(34_950))).toBe(349.5);
  });

  it('rounds a half-öre boundary away from zero', () => {
    // 0,005 kr = 0.5 öre both ways
    expect(fromKronor(0.005)).toBe(1);
    expect(fromKronor(-0.005)).toBe(-1);
  });
});

describe('addOre / subOre', () => {
  it('adds and subtracts negatives correctly', () => {
    expect(addOre(ore(100), ore(-150))).toBe(-50);
    expect(subOre(ore(-100), ore(50))).toBe(-150);
  });
});

describe('multiplyOre', () => {
  it('rounds half away from zero for both signs', () => {
    expect(multiplyOre(ore(1), new Decimal('0.5'))).toBe(1);
    expect(multiplyOre(ore(-1), new Decimal('0.5'))).toBe(-1);
  });

  it('handles a quantity of 0.001', () => {
    expect(multiplyOre(ore(100_000), new Decimal('0.001'))).toBe(100);
  });
});

describe('calculateLine', () => {
  it('follows the exact §3.3 order: round net, then VAT from rounded net', () => {
    const line = calculateLine({
      unitPriceOre: ore(3_333),
      quantity: new Decimal(1),
      vatRateBps: 2_500,
    });
    expect(line.netOre).toBe(3_333);
    expect(line.vatOre).toBe(833); // round(3333 * 0.25) = round(833.25) = 833
    expect(line.grossOre).toBe(4_166);
  });

  it('supports 0 % VAT', () => {
    const line = calculateLine({
      unitPriceOre: ore(10_000),
      quantity: new Decimal(2),
      vatRateBps: 0,
    });
    expect(line).toEqual({ netOre: 20_000, vatOre: 0, grossOre: 20_000 });
  });

  it('stays exact near the Postgres Int32 ceiling', () => {
    const line = calculateLine({
      unitPriceOre: ore(2_147_483_647),
      quantity: new Decimal(1),
      vatRateBps: 0,
    });
    expect(line.grossOre).toBe(2_147_483_647);
  });
});

describe('calculateLine with a per-line discount (§3.3)', () => {
  it('subtracts the discount from the subtotal before VAT', () => {
    // 1 000,00 kr subtotal, 200,00 kr off → 800,00 net, 25 % = 200,00 VAT.
    const line = calculateLine({
      unitPriceOre: ore(100_000),
      quantity: new Decimal(1),
      vatRateBps: 2_500,
      discountOre: ore(20_000),
    });
    expect(line).toEqual({ netOre: 80_000, vatOre: 20_000, grossOre: 100_000 });
  });

  it('computes VAT from the discounted net, not from the subtotal', () => {
    // Subtotal 33,33; 3,33 off → net 30,00; VAT = round(3000 * 0.25) = 750.
    // Taking VAT from the 3333 subtotal would give 833 — the §3.3 trap.
    const line = calculateLine({
      unitPriceOre: ore(3_333),
      quantity: new Decimal(1),
      vatRateBps: 2_500,
      discountOre: ore(333),
    });
    expect(line.netOre).toBe(3_000);
    expect(line.vatOre).toBe(750);
    expect(line.grossOre).toBe(3_750);
  });

  it('applies the discount once per line, not per unit', () => {
    // 3 × 100,00 = 300,00 subtotal, 50,00 off the line → 250,00 net.
    const line = calculateLine({
      unitPriceOre: ore(10_000),
      quantity: new Decimal(3),
      vatRateBps: 2_500,
      discountOre: ore(5_000),
    });
    expect(line).toEqual({ netOre: 25_000, vatOre: 6_250, grossOre: 31_250 });
  });

  it('treats an omitted discount as no discount', () => {
    const base = {
      unitPriceOre: ore(3_333),
      quantity: new Decimal(1),
      vatRateBps: 2_500,
    };
    expect(calculateLine(base)).toEqual(
      calculateLine({ ...base, discountOre: ore(0) }),
    );
  });
});

describe('sumLines', () => {
  it('sums 33 already-rounded lines of 33,33 kr rather than recomputing VAT', () => {
    const line = calculateLine({
      unitPriceOre: ore(3_333),
      quantity: new Decimal(1),
      vatRateBps: 2_500,
    });
    const total = sumLines(Array<typeof line>(33).fill(line));

    // Sum-then-round: 33 * 833 = 27489. Recomputing VAT from the summed net
    // (33 * 3333 = 109989) would give round(109989 * 0.25) = 27497 —
    // deliberately a different, wrong number.
    expect(total.netOre).toBe(33 * 3_333);
    expect(total.vatOre).toBe(33 * 833);
    expect(total.grossOre).toBe(33 * 4_166);
  });
});

describe('calculateOresRounding', () => {
  it('rounds the gross total to the nearest whole krona, display-only', () => {
    const result = calculateOresRounding(ore(10_049));
    expect(result.roundedOre).toBe(10_000);
    expect(result.roundingOre).toBe(-49);
  });

  it('rounds a negative total away from zero', () => {
    const result = calculateOresRounding(ore(-10_050));
    expect(result.roundedOre).toBe(-10_100);
    expect(result.roundingOre).toBe(-50);
  });
});

describe('inclToExclOre / exclToInclOre (§3.3, decision log 2026-12-21)', () => {
  it('converts an entered including-VAT price to the stored excluding one', () => {
    expect(inclToExclOre(ore(118_750), 2_500)).toBe(95_000);
    expect(inclToExclOre(ore(12_500), 2_500)).toBe(10_000);
    expect(inclToExclOre(ore(11_200), 1_200)).toBe(10_000);
    expect(inclToExclOre(ore(10_600), 600)).toBe(10_000);
  });

  it('a zero VAT rate is the identity, not a division by zero', () => {
    expect(inclToExclOre(ore(99_900), 0)).toBe(99_900);
    expect(exclToInclOre(ore(99_900), 0)).toBe(99_900);
  });

  it('reads an excluding-VAT amount back exactly as §3.3 computes the line', () => {
    const exclOre = ore(95_000);
    const line = calculateLine({
      unitPriceOre: exclOre,
      quantity: new Decimal(1),
      vatRateBps: 2_500,
    });
    // The figure under the field and the figure on the document are the same
    // number, computed the same way — not two roundings of one price.
    expect(exclToInclOre(exclOre, 2_500)).toBe(line.grossOre);
  });

  it('round-trips every realistic price, to the öre', () => {
    for (let kronor = 1; kronor <= 5_000; kronor += 1) {
      const incl = ore(kronor * 100);
      const excl = inclToExclOre(incl, 2_500);
      expect(exclToInclOre(excl, 2_500)).toBe(incl);
    }
  });

  it('is documented as lossy in the small, rather than silently so', () => {
    // 7 öre including 25 % stores 6, which reads back as 8. The entry field
    // shows the stored value's own including-VAT figure for exactly this
    // reason — the öre belongs on screen, not on the customer's copy.
    const stored = inclToExclOre(ore(7), 2_500);
    expect(stored).toBe(6);
    expect(exclToInclOre(stored, 2_500)).toBe(8);
  });

  it('rounds half away from zero, like every other öre operation', () => {
    // 10 öre including 25 % is 8 exactly; 9 öre is 7.2 → 7; 11 is 8.8 → 9.
    expect(inclToExclOre(ore(10), 2_500)).toBe(8);
    expect(inclToExclOre(ore(9), 2_500)).toBe(7);
    expect(inclToExclOre(ore(11), 2_500)).toBe(9);
  });
});
