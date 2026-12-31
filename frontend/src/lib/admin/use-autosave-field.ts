'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { notifyError } from '@/components/admin/notify';
import { useSaveReports } from '@/components/admin/save-status';
import {
  createAutosaveField,
  type AutosaveField,
  type AutosaveOptions,
  type AutosaveState,
} from './autosave-field';

export interface AutosaveFieldOptions<Value> extends AutosaveOptions<Value> {
  /** What the page calls the field when it says that it is not saved. */
  readonly label: string;
  /** The server's value. */
  readonly value: Value;
  /** It can no longer be saved, so only the server's value may be shown. */
  readonly isLocked?: boolean;
}

/**
 * A field that saves itself when `commit` is called, usually on blur, and that
 * tells the page around it whenever it is not saved. See `autosave-field.ts`.
 */
export function useAutosaveField<Value>({
  label,
  value,
  save,
  validate,
  normalise,
  isLocked = false,
}: AutosaveFieldOptions<Value>): AutosaveState<Value> &
  Pick<AutosaveField<Value>, 'edit' | 'markUnreadable' | 'commit'> {
  const id = useId();
  const reports = useSaveReports();
  const isMounted = useRef(false);
  const [field] = useState(() =>
    createAutosaveField(value, { save, validate, normalise }),
  );
  const state = useSyncExternalStore(
    field.subscribe,
    field.getState,
    field.getState,
  );
  const { phase, canRetry } = state;

  useEffect(() => {
    field.configure({
      validate,
      normalise,
      save: async (next) => {
        try {
          await save(next);
        } catch (error) {
          // Leaving the page is how the last field on it is left. Nothing on
          // screen can say that it failed any more.
          if (!isMounted.current) {
            notifyError(error);
          }
          throw error;
        }
      },
    });
  });

  useEffect(() => {
    field.adopt(value);
  }, [field, value]);

  useEffect(() => {
    if (isLocked) {
      field.reset();
    }
  }, [field, isLocked]);

  useEffect(() => {
    reports?.set(
      id,
      phase === 'clean'
        ? null
        : {
            label,
            phase,
            retry: canRetry ? () => void field.commit() : undefined,
            discard: field.reset,
          },
    );
  }, [reports, id, label, phase, canRetry, field]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      reports?.set(id, null);
    };
  }, [reports, id]);

  return {
    ...state,
    edit: field.edit,
    markUnreadable: field.markUnreadable,
    commit: field.commit,
  };
}
