'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  GripVerticalIcon,
  ListIcon,
  TrashIcon,
} from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import {
  WORK_ORDER_LINE_TYPE_LABELS,
  isWorkOrderLocked,
  ore,
  type Ore,
  type UpdateWorkOrderLineInput,
  type WorkOrderDetail,
  type WorkOrderLine,
} from 'shared';
import { AddWorkOrderLineDialog } from '@/components/admin/add-work-order-line-dialog';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { EmptyState } from '@/components/admin/states';
import { PriceInclVatInput } from '@/components/form/price-incl-vat-input';
import { QuantityInput } from '@/components/form/quantity-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDraftField } from '@/lib/admin/use-draft-field';
import { useArticle } from '@/lib/api/articles';
import {
  useDeleteWorkOrderLine,
  useReorderWorkOrderLines,
  useUpdateWorkOrderLine,
} from '@/lib/api/work-orders';
import { formatCurrency } from '@/lib/format/currency';
import { cn } from '@/lib/utils';

/**
 * The one column definition the header row and every line share.
 *
 * Each row used to declare its own grid ending in an `auto` column, so the
 * columns were sized by each row's own content and drifted a few pixels
 * against each other down the list (UI_UX_AUDIT W2). Every column but the
 * description is now a fixed width, which is what makes independent grids of
 * equal width line up exactly.
 *
 * The breakpoint is the list's own width, not the window's: beside the context
 * column a 1280 px window leaves the lines less room than a tablet does, and
 * the fixed columns then squeezed the description to nothing.
 */
const LINE_GRID_COLUMNS =
  '@[45rem]:grid-cols-[16px_minmax(0,1fr)_104px_120px_120px_104px_36px]';

function WorkOrderLineRow({
  workOrderId,
  line,
  index,
  lineCount,
  locked,
  reorderDisabled,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  readonly workOrderId: string;
  readonly line: WorkOrderLine;
  readonly index: number;
  readonly lineCount: number;
  readonly locked: boolean;
  readonly reorderDisabled: boolean;
  readonly onMove: (index: number, direction: -1 | 1) => void;
  readonly onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  readonly onDragOver: (event: DragEvent<HTMLLIElement>) => void;
  readonly onDrop: (event: DragEvent<HTMLLIElement>) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const updateLine = useUpdateWorkOrderLine(workOrderId, line.id);
  const deleteLine = useDeleteWorkOrderLine(workOrderId);
  const articleQuery = useArticle(
    line.type === 'PART' ? (line.articleId ?? null) : null,
  );

  const descriptionField = useDraftField(line.description);
  const quantityField = useDraftField(line.quantity);
  const priceField = useDraftField<Ore>(ore(line.unitPriceOre));
  const discountField = useDraftField<Ore>(ore(line.discountOre));

  /**
   * Clears "dirty" only once the write actually lands. Clearing it
   * unconditionally before the request settles would mark a *failed* save
   * clean too — inviting a later background refetch to silently replace the
   * user's still-unsaved edit with the old server value, exactly the kind of
   * quiet data loss `useDraftField` exists to prevent.
   */
  async function commit(patch: UpdateWorkOrderLineInput): Promise<boolean> {
    try {
      await updateLine.mutateAsync(patch);
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  }

  async function commitDescription(): Promise<void> {
    const trimmed = descriptionField.draft.trim();
    if (trimmed === '' || trimmed === line.description) {
      descriptionField.clearDirty();
      return;
    }
    if (await commit({ description: trimmed })) {
      descriptionField.clearDirty();
    }
  }

  async function commitQuantity(): Promise<void> {
    const value = quantityField.draft;
    if (value === line.quantity) {
      quantityField.clearDirty();
      return;
    }
    if (await commit({ quantity: value })) {
      quantityField.clearDirty();
    }
  }

  async function commitPrice(): Promise<void> {
    const value = priceField.draft;
    if (value === line.unitPriceOre) {
      priceField.clearDirty();
      return;
    }
    if (await commit({ unitPriceOre: value })) {
      priceField.clearDirty();
    }
  }

  /**
   * F14.1.2 — the per-line discount (§3.3), deducted before VAT.
   *
   * The backend refuses one larger than the line's own amount, by field, and
   * re-checks it whenever the price or the quantity changes — so a rejection
   * here is a real answer about this line, and `useDraftField` keeps the
   * entered value on screen rather than reverting it under the user.
   */
  async function commitDiscount(): Promise<void> {
    const value = discountField.draft;
    if (value === line.discountOre) {
      discountField.clearDirty();
      return;
    }
    if (await commit({ discountOre: value })) {
      discountField.clearDirty();
    }
  }

  async function handleDelete(): Promise<void> {
    try {
      await deleteLine.mutateAsync(line.id);
      notifySuccess('Raden är borttagen.');
      setConfirmDelete(false);
    } catch (error) {
      notifyError(error);
    }
  }

  const currentArticlePriceOre = articleQuery.data?.salesPriceOre;
  const priceDiffers =
    currentArticlePriceOre !== undefined &&
    currentArticlePriceOre !== line.unitPriceOre;

  const actions = locked ? null : (
    // Hidden outright on a locked order rather than rendered disabled: three
    // dead controls on every row read as "temporarily unavailable" and
    // invite clicking, when the order can never accept them again.
    <div className="flex items-center gap-1 @[45rem]:flex-col @[45rem]:items-stretch">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={reorderDisabled || index === 0}
        aria-label="Flytta upp"
        onClick={() => {
          onMove(index, -1);
        }}
      >
        <ArrowUpIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={reorderDisabled || index === lineCount - 1}
        aria-label="Flytta ner"
        onClick={() => {
          onMove(index, 1);
        }}
      >
        <ArrowDownIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Ta bort rad"
        onClick={() => {
          setConfirmDelete(true);
        }}
      >
        <TrashIcon aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <li
      draggable={!locked && !reorderDisabled}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        'flex flex-col gap-2 border-b border-border py-3 last:border-b-0',
        // With room for it the row joins the shared column grid declared on the
        // list, so every row and the header line up. Below it the columns
        // cannot fit — 28 + 120 + 140 px of fixed width left the description
        // at zero — so the row becomes a stacked card instead.
        '@[45rem]:grid @[45rem]:items-start @[45rem]:gap-3',
        LINE_GRID_COLUMNS,
      )}
    >
      <div className="flex items-center justify-between gap-2 @[45rem]:hidden">
        <span className="text-xs text-muted-foreground">
          {WORK_ORDER_LINE_TYPE_LABELS[line.type]}
        </span>
        {actions}
      </div>

      <div className="hidden justify-center pt-2 text-muted-foreground @[45rem]:flex">
        {locked ? null : (
          <GripVerticalIcon
            aria-hidden="true"
            className="size-4 shrink-0 cursor-grab"
          />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <Input
          aria-label="Beskrivning"
          value={descriptionField.draft}
          disabled={locked}
          onChange={(event) => {
            descriptionField.onChange(event.currentTarget.value);
          }}
          onBlur={() => {
            void commitDescription();
          }}
        />
        <p className="text-xs text-muted-foreground">
          <span className="@max-[45rem]:hidden">
            {WORK_ORDER_LINE_TYPE_LABELS[line.type]}
          </span>
          {priceDiffers && currentArticlePriceOre !== undefined ? (
            <>
              <span className="@max-[45rem]:hidden"> · </span>
              Artikelns nuvarande pris är{' '}
              {formatCurrency(ore(currentArticlePriceOre))}. Radens pris
              behålls.
            </>
          ) : null}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 @[45rem]:contents">
        <QuantityInput
          aria-label="Antal"
          unit={line.unit}
          value={quantityField.draft}
          disabled={locked}
          onChange={(value) => {
            if (value !== null) {
              quantityField.onChange(value);
            }
          }}
          onBlur={() => {
            void commitQuantity();
          }}
        />

        {/* Entered including VAT, stored excluding it (decision log
            2026-12-21). The line's own `vatRateBps` is the rate, not the
            workshop's standard one: a line snapshots its rate and an old
            line must regross with the rate it was written at. */}
        <PriceInclVatInput
          aria-label="Á-pris inkl. moms"
          valueExclOre={priceField.draft}
          vatRateBps={line.vatRateBps}
          disabled={locked}
          onChangeExclOre={(value) => {
            if (value !== null) {
              priceField.onChange(value);
            }
          }}
          onBlur={() => {
            void commitPrice();
          }}
        />

        <PriceInclVatInput
          aria-label="Rabatt inkl. moms"
          valueExclOre={discountField.draft}
          vatRateBps={line.vatRateBps}
          disabled={locked}
          onChangeExclOre={(value) => {
            if (value !== null) {
              discountField.onChange(value);
            }
          }}
          onBlur={() => {
            void commitDiscount();
          }}
        />
      </div>

      <span className="pt-2 text-right font-medium tabular-nums">
        <span className="text-xs font-normal text-muted-foreground @[45rem]:hidden">
          Summa{' '}
        </span>
        {formatCurrency(ore(line.totals.grossOre))}
      </span>

      <div className="hidden @[45rem]:block">{actions}</div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Ta bort rad"
        description={`Raden "${line.description}" tas bort från arbetsordern.`}
        confirmLabel="Ta bort rad"
        isPending={deleteLine.isPending}
        onConfirm={() => {
          void handleDelete();
        }}
      />
    </li>
  );
}

/**
 * F9.3 — lines. Drag-and-drop reorders (native HTML5 drag, the same
 * mechanism F8's calendar uses for rescheduling), with "Flytta upp"/"Flytta
 * ner" buttons as the required keyboard alternative (F9.3.4). Locked once
 * the order is `COMPLETED` or `CANCELLED`, mirroring the backend's own lock
 * (`bumpVersionForLineWrite`) rather than only discovering it from a failed
 * request.
 */
export function WorkOrderLines({
  workOrder,
}: {
  readonly workOrder: WorkOrderDetail;
}) {
  const reorder = useReorderWorkOrderLines(workOrder.id);
  const draggedIdRef = useRef<string | null>(null);
  const locked = isWorkOrderLocked(workOrder.status);
  const lines = workOrder.lines;

  function commitOrder(nextLineIds: readonly string[]): void {
    reorder.mutate(
      { lineIds: [...nextLineIds] },
      {
        onError: (error) => {
          notifyError(error);
        },
      },
    );
  }

  function moveLine(index: number, direction: -1 | 1): void {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= lines.length) {
      return;
    }
    const next = [...lines];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) {
      return;
    }
    next.splice(targetIndex, 0, moved);
    commitOrder(next.map((line) => line.id));
  }

  function handleDrop(
    targetLineId: string,
    event: DragEvent<HTMLLIElement>,
  ): void {
    event.preventDefault();
    const draggedId =
      event.dataTransfer.getData('text/plain') || draggedIdRef.current;
    draggedIdRef.current = null;
    if (draggedId === null || draggedId === '' || draggedId === targetLineId) {
      return;
    }
    const fromIndex = lines.findIndex((line) => line.id === draggedId);
    const toIndex = lines.findIndex((line) => line.id === targetLineId);
    if (fromIndex === -1 || toIndex === -1) {
      return;
    }
    const next = [...lines];
    const [moved] = next.splice(fromIndex, 1);
    if (moved === undefined) {
      return;
    }
    next.splice(toIndex, 0, moved);
    commitOrder(next.map((line) => line.id));
  }

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        {/* The lock is announced once, as a banner at the top of the page
            (`work-order-detail.tsx`), not repeated here. */}
        <h2 className="text-sm font-medium">Rader</h2>
        {locked ? null : <AddWorkOrderLineDialog workOrderId={workOrder.id} />}
      </div>

      {lines.length === 0 ? (
        <EmptyState
          icon={ListIcon}
          inline
          message="Inga rader ännu. Lägg till den första."
        />
      ) : (
        <>
          {/* Column headers, so "Antal" and "À-pris" are not guessed from
              helper text under the inputs. Hidden without room for them, where the row
              is a stacked card with its own labels. */}
          <div
            aria-hidden="true"
            className={cn(
              'hidden border-b border-border pb-2 text-xs font-medium text-muted-foreground @[45rem]:grid @[45rem]:gap-3',
              LINE_GRID_COLUMNS,
            )}
          >
            <span />
            <span>Beskrivning</span>
            <span>Antal</span>
            <span>À-pris inkl. moms</span>
            <span>Rabatt inkl. moms</span>
            <span className="text-right">Summa</span>
            <span />
          </div>
          <ul className="flex flex-col">
            {lines.map((line, index) => (
              <WorkOrderLineRow
                key={line.id}
                workOrderId={workOrder.id}
                line={line}
                index={index}
                lineCount={lines.length}
                locked={locked}
                reorderDisabled={reorder.isPending}
                onMove={moveLine}
                onDragStart={(event) => {
                  draggedIdRef.current = line.id;
                  event.dataTransfer.setData('text/plain', line.id);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                }}
                onDrop={(event) => {
                  handleDrop(line.id, event);
                }}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
