'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  GripVerticalIcon,
  ListIcon,
  TrashIcon,
} from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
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
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAutosaveField } from '@/lib/admin/use-autosave-field';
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
  '@[45rem]:grid-cols-[16px_minmax(0,1fr)_104px_120px_120px_104px_44px]';

/** With room for it the column says what a number is; stacked, this does. */
function LineField({
  label,
  error,
  children,
}: {
  readonly label: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span
        aria-hidden="true"
        className="text-xs text-muted-foreground @[45rem]:hidden"
      >
        {label}
      </span>
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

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

  const save = (patch: UpdateWorkOrderLineInput) =>
    updateLine.mutateAsync(patch);
  const labelled = (field: string) => `${field} på ”${line.description}”`;

  const descriptionField = useAutosaveField({
    label: labelled('Beskrivning'),
    value: line.description,
    save: (description) => save({ description }),
    normalise: (text) => text.trim(),
    validate: (text) =>
      text === '' ? 'Beskrivningen får inte vara tom.' : undefined,
    isLocked: locked,
  });
  const quantityField = useAutosaveField({
    label: labelled('Antal'),
    value: line.quantity,
    save: (quantity) => save({ quantity }),
    isLocked: locked,
  });
  const priceField = useAutosaveField<Ore>({
    label: labelled('Á-pris'),
    value: ore(line.unitPriceOre),
    save: (unitPriceOre) => save({ unitPriceOre }),
    isLocked: locked,
  });
  /**
   * F14.1.2 — the per-line discount (§3.3), deducted before VAT. The backend
   * refuses one larger than the line's own amount, and re-checks it whenever
   * the price or the quantity changes.
   */
  const discountField = useAutosaveField<Ore>({
    label: labelled('Rabatt'),
    value: ore(line.discountOre),
    save: (discountOre) => save({ discountOre }),
    isLocked: locked,
  });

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
        size="icon-lg"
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
        size="icon-lg"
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
        size="icon-lg"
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
          aria-invalid={descriptionField.phase === 'failed'}
          onChange={(event) => {
            descriptionField.edit(event.currentTarget.value);
          }}
          onBlur={() => {
            void descriptionField.commit();
          }}
        />
        <FieldError>{descriptionField.error}</FieldError>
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

      <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @[45rem]:contents">
        <LineField label="Antal" error={quantityField.error}>
          <QuantityInput
            key={quantityField.resets}
            aria-label="Antal"
            unit={line.unit}
            value={quantityField.draft}
            disabled={locked}
            aria-invalid={quantityField.phase === 'failed'}
            onChange={(value) => {
              if (value !== null) {
                quantityField.edit(value);
              }
            }}
            onUnreadable={quantityField.markUnreadable}
            onBlur={() => {
              void quantityField.commit();
            }}
          />
        </LineField>

        {/* Entered including VAT, stored excluding it (decision log
            2026-12-21). The line's own `vatRateBps` is the rate, not the
            workshop's standard one: a line snapshots its rate and an old
            line must regross with the rate it was written at. */}
        <LineField label="Á-pris inkl. moms" error={priceField.error}>
          <PriceInclVatInput
            key={priceField.resets}
            aria-label="Á-pris inkl. moms"
            valueExclOre={priceField.draft}
            vatRateBps={line.vatRateBps}
            disabled={locked}
            aria-invalid={priceField.phase === 'failed'}
            onChangeExclOre={(value) => {
              if (value !== null) {
                priceField.edit(value);
              }
            }}
            onUnreadable={priceField.markUnreadable}
            onBlur={() => {
              void priceField.commit();
            }}
          />
        </LineField>

        <LineField label="Rabatt inkl. moms" error={discountField.error}>
          <PriceInclVatInput
            key={discountField.resets}
            aria-label="Rabatt inkl. moms"
            valueExclOre={discountField.draft}
            vatRateBps={line.vatRateBps}
            disabled={locked}
            aria-invalid={discountField.phase === 'failed'}
            onChangeExclOre={(value) => {
              if (value !== null) {
                discountField.edit(value);
              }
            }}
            onUnreadable={discountField.markUnreadable}
            onBlur={() => {
              void discountField.commit();
            }}
          />
        </LineField>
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
