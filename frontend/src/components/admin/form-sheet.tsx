'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailSkeleton } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useReturnFocus } from '@/lib/admin/use-return-focus';
import { useUnsavedWarning } from '@/lib/admin/use-unsaved-warning';

/**
 * Where a booking or a request is read and edited: beside the calendar on a
 * desktop, the whole screen on a phone (F13.6.1).
 *
 * The two are one element with different styles. Turning a tablet or resizing
 * the window therefore never mounts a second, empty form.
 *
 * Mount it only while it is open. Every way out goes through the same question
 * when something would be lost: Escape, the cross, a click outside, the
 * caller's own cancel button, and the browser's Back.
 */
export function FormSheet({
  title,
  description,
  isDirty,
  isPending = false,
  onClose,
  step,
  initialFocusId,
  footer,
  children,
}: {
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly isDirty: boolean;
  /** While saving, the form stays: closing would hide how it went. */
  readonly isPending?: boolean;
  readonly onClose: () => void;
  /** Which part of a longer flow is shown. A new one is announced. */
  readonly step?: string;
  /** The field to start in. Without one it is the title, which is read out. */
  readonly initialFocusId?: string;
  readonly footer: (requestClose: () => void) => ReactNode;
  readonly children: ReactNode;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const returnFocus = useReturnFocus(true);
  useUnsavedWarning(isDirty, { guardsQuery: true });

  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    // The button that changed the step is gone, and focus with it.
    if (shownStep.current !== step) {
      shownStep.current = step;
      titleRef.current?.focus();
    }
  }, [step]);

  function requestClose(): void {
    if (isPending) {
      return;
    }
    if (isDirty) {
      setIsAsking(true);
      return;
    }
    onClose();
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) {
          requestClose();
        }
      }}
    >
      <SheetContent
        className="gap-0 data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const field =
            initialFocusId === undefined
              ? null
              : document.getElementById(initialFocusId);
          (field ?? titleRef.current)?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader className="shrink-0 gap-1 border-b border-border pr-14">
          <SheetTitle
            ref={titleRef}
            tabIndex={-1}
            className="text-lg break-words outline-none"
          >
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {/* The only part that scrolls, so the actions stay reachable above a
            software keyboard and never cover the last field. */}
        <div className="flex min-h-0 flex-1 scroll-pb-4 flex-col gap-5 overflow-y-auto p-4">
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {footer(requestClose)}
        </div>
        <ConfirmDialog
          open={isAsking}
          onOpenChange={setIsAsking}
          title="Kasta det du har skrivit?"
          description="Ändringarna är inte sparade och går inte att få tillbaka."
          confirmLabel="Kasta ändringarna"
          cancelLabel="Fortsätt redigera"
          onConfirm={() => {
            setIsAsking(false);
            onClose();
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

/** The same surface while the records the form starts from are read. */
export function LoadingFormSheet({
  title,
  description,
  onClose,
}: {
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly onClose: () => void;
}) {
  return (
    <FormSheet
      title={title}
      description={description}
      isDirty={false}
      onClose={onClose}
      footer={(requestClose) => (
        <Button
          size="lg"
          type="button"
          variant="secondary"
          onClick={requestClose}
        >
          Avbryt
        </Button>
      )}
    >
      <DetailSkeleton />
    </FormSheet>
  );
}
