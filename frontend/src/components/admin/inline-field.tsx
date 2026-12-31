'use client';

import { CheckIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { notifyUndoable } from '@/components/admin/notify';
import { useSaveReports } from '@/components/admin/save-status';
import { DatePicker } from '@/components/form/date-picker';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAutosaveField } from '@/lib/admin/use-autosave-field';

const SAVED_INDICATOR_MS = 2000;

export interface InlineFieldProps {
  readonly label: string;
  readonly value: string;
  /** Receives the trimmed value — `''` for a cleared optional field. */
  readonly onSave: (next: string) => Promise<void>;
  readonly multiline?: boolean;
  /**
   * Never `number`: such an input answers `''` for text it cannot read, and
   * the field would be cleared instead of corrected. See `inputMode`.
   */
  readonly type?: 'text' | 'email' | 'tel' | 'date';
  /** Digits on a phone's keyboard, for a value that is validated as text. */
  readonly inputMode?: 'numeric';
  readonly placeholder?: string;
  /** Blocks clearing the field entirely rather than saving `''`. */
  readonly required?: boolean;
  /**
   * Returns a Swedish error message, or `undefined` when the value is fine.
   * Not run against `''` on an optional field — that is a clear, not a
   * malformed value, and `shared`'s field schemas (an email, an org number)
   * are not written to accept empty.
   */
  readonly validate?: (value: string) => string | undefined;
  /**
   * Read-only, with a reason. A completed work order is locked by the
   * backend, and the screen used to say so in one sentence inside the lines
   * card while its description, note and odometer fields stayed editable and
   * went on auto-saving (UI_UX_AUDIT W4).
   */
  readonly disabled?: boolean;
  /**
   * Offers "Ångra" in the toast after a successful save, restoring the value
   * this field held before it. Off by default: a field whose save has side
   * effects beyond the value itself cannot be undone by writing the old one
   * back, and silently pretending otherwise would be worse than no undo.
   */
  readonly undoable?: boolean;
}

/**
 * One field, saved on blur (F6.2.1, F6.2.4).
 *
 * Neither field asks for a form-wide submit button: §9.7 wants a mechanic to
 * fix a phone number in three taps, not open a dialog for it. Saving is
 * skipped entirely when the value did not change, so tabbing through a form
 * without editing anything sends no requests. The status line is
 * `aria-live="polite"` so "Sparat" reaches a screen reader the same way it
 * reaches a sighted user glancing back at the field.
 */
export function InlineField({
  label,
  value,
  onSave,
  multiline = false,
  type = 'text',
  inputMode,
  placeholder,
  required = false,
  validate,
  disabled = false,
  undoable = false,
}: InlineFieldProps) {
  const id = useId();
  const isAnnouncedByPage = useSaveReports() !== null;
  const [showsSaved, setShowsSaved] = useState(false);
  const savedTimer = useRef<number | undefined>(undefined);
  const field = useAutosaveField({
    label,
    value,
    save: onSave,
    isLocked: disabled,
    normalise: (text) => text.trim(),
    validate: (text) =>
      text !== ''
        ? validate?.(text)
        : required
          ? 'Fältet får inte vara tomt.'
          : undefined,
  });

  useEffect(
    () => () => {
      window.clearTimeout(savedTimer.current);
    },
    [],
  );

  function edit(text: string): void {
    setShowsSaved(false);
    field.edit(text);
  }

  async function commit(): Promise<void> {
    const previous = value;
    if ((await field.commit()) !== 'saved') {
      return;
    }
    setShowsSaved(true);
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => {
      setShowsSaved(false);
    }, SAVED_INDICATOR_MS);
    if (undoable && !(required && previous === '')) {
      notifyUndoable(`${label} sparad.`, () => {
        edit(previous);
        void field.commit();
      });
    }
  }

  const invalid = field.phase === 'failed';
  const isSaved = showsSaved && field.phase === 'clean';
  const aria = {
    id,
    'aria-invalid': invalid ? (true as const) : undefined,
    disabled,
  };

  return (
    <Field data-invalid={invalid ? 'true' : undefined}>
      <FieldLabel htmlFor={id} className="flex items-center gap-1.5">
        {label}
        {/*
         * A check beside the label, not only grey text below it. Auto-save
         * is invisible by design, and its one acknowledgement was easy to
         * miss entirely (UI_UX_AUDIT M2).
         */}
        {isSaved ? (
          <CheckIcon aria-hidden="true" className="size-3.5 text-status-moss" />
        ) : null}
      </FieldLabel>
      {multiline ? (
        <Textarea
          {...aria}
          value={field.draft}
          placeholder={placeholder}
          onChange={(event) => {
            edit(event.target.value);
          }}
          onBlur={() => {
            void commit();
          }}
        />
      ) : type === 'date' ? (
        <DatePicker
          {...aria}
          value={field.draft === '' ? null : field.draft}
          optional={!required}
          onChange={(next) => {
            edit(next ?? '');
            void commit();
          }}
        />
      ) : (
        <Input
          {...aria}
          type={type}
          inputMode={inputMode}
          value={field.draft}
          placeholder={placeholder}
          onChange={(event) => {
            edit(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          onBlur={() => {
            void commit();
          }}
        />
      )}
      <span
        aria-live={isAnnouncedByPage ? 'off' : 'polite'}
        className="block text-xs text-muted-foreground"
      >
        {field.phase === 'saving' ? 'Sparar …' : null}
        {isSaved ? 'Sparat' : null}
      </span>
      {field.error === undefined ? null : (
        <FieldError>{field.error}</FieldError>
      )}
    </Field>
  );
}
