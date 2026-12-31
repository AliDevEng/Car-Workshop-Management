'use client';

import { EllipsisIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface MenuAction {
  readonly label: string;
  readonly onSelect: () => void;
  /** Last and apart from the others, in the colour of what cannot be undone. */
  readonly isDestructive?: boolean;
}

/** The rarer actions of a page, behind one button beside the main one. */
export function MoreActions({
  actions,
  disabled = false,
}: {
  readonly actions: readonly MenuAction[];
  readonly disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Acted on once the menu has closed and given focus back, so that a dialog
  // it opens has somewhere to return focus to.
  const chosen = useRef<MenuAction | null>(null);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label="Fler åtgärder"
          disabled={disabled}
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Fler åtgärder"
        className="flex w-64 flex-col p-1"
        onCloseAutoFocus={() => {
          const action = chosen.current;
          chosen.current = null;
          action?.onSelect();
        }}
      >
        {actions.map((action, index) => (
          <Button
            key={action.label}
            type="button"
            variant="ghost"
            size="lg"
            className={cn(
              'justify-start px-3 text-sm',
              action.isDestructive === true &&
                'text-destructive hover:text-destructive',
              action.isDestructive === true &&
                index > 0 &&
                'mt-1 border-t border-border',
            )}
            onClick={() => {
              chosen.current = action;
              setIsOpen(false);
            }}
          >
            {action.label}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
