import { ore, type DocumentTotalsDto } from 'shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency } from '@/lib/format/currency';

/**
 * F9.4 — the sticky totals panel. Every figure comes straight from
 * `documentTotalsSchema`, computed once in `shared/work-order-totals.ts` and
 * never recalculated here (CLAUDE.md, §3.3): the screen cannot disagree with
 * the PDF a quote or protocol will later print from the same numbers.
 */
export function WorkOrderTotalsPanel({
  totals,
  discountOre = 0,
}: {
  readonly totals: DocumentTotalsDto;
  /**
   * The per-line discounts, summed by the backend (§3.3). Shown only when
   * there is one: a row reading "0,00 kr" on the great majority of jobs is
   * noise, and its absence says the same thing.
   */
  readonly discountOre?: number;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Summering</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {discountOre === 0 ? null : (
          <div className="flex items-center justify-between gap-2">
            {/* Above the net, because the net is what is left after it. */}
            <span className="text-muted-foreground">Rabatt</span>
            <span className="tabular-nums">
              −{formatCurrency(ore(discountOre))}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Netto</span>
          <span className="tabular-nums">
            {formatCurrency(ore(totals.netOre))}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Moms</span>
          <span className="tabular-nums">
            {formatCurrency(ore(totals.vatOre))}
          </span>
        </div>
        {totals.roundingOre === 0 ? null : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Öresavrundning</span>
            <span className="tabular-nums">
              {formatCurrency(ore(totals.roundingOre))}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-base font-semibold">
          <span>
            Att betala{' '}
            <span className="text-xs font-normal text-muted-foreground">
              inkl. moms
            </span>
          </span>
          <span className="tabular-nums">
            {formatCurrency(ore(totals.roundedGrossOre))}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
