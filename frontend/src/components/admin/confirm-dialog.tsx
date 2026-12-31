'use client';

import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useReturnFocus } from '@/lib/admin/use-return-focus';

/**
 * Confirmation before a destructive action (F1.5.2).
 *
 * Two rules from §9.7 are enforced by the API rather than by discipline:
 *
 *  - **`confirmLabel` is required and names what happens.** There is no
 *    default of "OK" or "Bekräfta", because a dialog whose button says
 *    "Bekräfta" makes the user re-read the prose to find out what they are
 *    agreeing to. It says *"Ta bort arbetsorder"*, and the toast afterwards
 *    uses the same words.
 *  - **`description` is required and says what will happen**, including what
 *    cannot be undone.
 *
 * Radix handles focus trapping, `Escape`, the click-outside dismissal and
 * returning focus to the trigger, which is what F1.1.4 asks to be checked.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Avbryt',
  onConfirm,
  isPending = false,
  destructive = true,
  returnFocusTo,
  children,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly isPending?: boolean;
  readonly destructive?: boolean;
  /** Where focus goes if confirming removes the control that opened this. */
  readonly returnFocusTo?: RefObject<HTMLElement | null>;
  /** An optional trigger. Omit when opening the dialog from elsewhere. */
  readonly children?: ReactNode;
}) {
  const returnFocus = useReturnFocus(open, returnFocusTo);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary" size="md" disabled={isPending}>
              {cancelLabel}
            </Button>
          </DialogClose>
          <Button
            variant={destructive ? 'destructive' : 'primary'}
            size="md"
            onClick={onConfirm}
            isPending={isPending}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
