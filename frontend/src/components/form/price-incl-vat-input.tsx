'use client';

import { exclToInclOre, inclToExclOre, type Ore } from 'shared';
import {
  MoneyInput,
  type MoneyInputProps,
} from '@/components/form/money-input';
import { formatCurrency } from '@/lib/format';

/**
 * A price field a workshop types **including VAT** into, over a value that is
 * stored **excluding VAT** (§3.3, decision log 2026-12-21).
 *
 * The owner's reason for the change is the whole design: the number that
 * matters at the counter is what the customer pays, and a field in the other
 * unit means doing the VAT in your head on every line. So the box takes the
 * gross figure and `shared/money.ts` converts it — nothing here divides by a
 * VAT rate, exactly as nothing outside `shared/units.ts` converts mil to km.
 *
 * The preview line says what is stored, and says so from the *stored* value
 * rather than echoing the input. The conversion is lossy by an öre at very
 * small amounts (§3.3: 7 öre including 25 % stores 6, which reads back as 8),
 * and the honest place for that öre to appear is under the field, before it
 * appears on a customer's copy. At any realistic price the two agree and the
 * second clause never renders.
 */
export type PriceInclVatInputProps = Omit<
  MoneyInputProps,
  'value' | 'onChange' | 'preview'
> & {
  /** The stored amount, excluding VAT, or `null` when the field is empty. */
  readonly valueExclOre: Ore | null;
  /** This line's VAT rate in basis points — `2500` is 25 %. */
  readonly vatRateBps: number;
  readonly onChangeExclOre: (value: Ore | null) => void;
};

export function PriceInclVatInput({
  valueExclOre,
  vatRateBps,
  onChangeExclOre,
  ...props
}: PriceInclVatInputProps) {
  function describe(typedInclOre: Ore): string {
    const storedExclOre = inclToExclOre(typedInclOre, vatRateBps);
    const storedInclOre = exclToInclOre(storedExclOre, vatRateBps);
    const stored = `Sparas som ${formatCurrency(storedExclOre)} exkl. moms`;
    return storedInclOre === typedInclOre
      ? stored
      : `${stored} · blir ${formatCurrency(storedInclOre)} inkl. moms`;
  }

  return (
    <MoneyInput
      {...props}
      value={
        valueExclOre === null ? null : exclToInclOre(valueExclOre, vatRateBps)
      }
      onChange={(typedInclOre: Ore | null) => {
        onChangeExclOre(
          typedInclOre === null
            ? null
            : inclToExclOre(typedInclOre, vatRateBps),
        );
      }}
      preview={describe}
    />
  );
}
