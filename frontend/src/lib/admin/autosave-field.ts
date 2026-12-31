/**
 * One field that saves itself when it is left, and that always knows whether
 * what is on screen is what the server has.
 *
 *  - `clean`: the same on both sides.
 *  - `dirty`: edited, and not sent yet.
 *  - `saving`: on its way.
 *  - `failed`: refused or lost. What was typed stays until it is saved,
 *    corrected or given up.
 *
 * A server value that arrives in the meantime (another field's save brings the
 * whole record back) only replaces what is shown while the field is clean.
 *
 * No React in here: a save can outlive the render that started it, and "undo"
 * and "try again" are pressed long after. They need the field as it is now, not
 * as some closure remembers it. `useAutosaveField` connects it to a component.
 */

export type SavePhase = 'clean' | 'dirty' | 'saving' | 'failed';

export interface AutosaveState<Value> {
  readonly draft: Value;
  readonly phase: SavePhase;
  /** Why it is `failed`. Absent when the input explains it itself. */
  readonly error: string | undefined;
  /** What is typed cannot be read as a value at all, so it cannot be sent. */
  readonly isUnreadable: boolean;
  /** The server refused it or never answered, so it can be sent again. */
  readonly canRetry: boolean;
  /** Changes when the text is given up; an input with text of its own is
   * keyed by it, because the value alone need not have changed. */
  readonly resets: number;
}

export interface AutosaveOptions<Value> {
  readonly save: (value: Value) => Promise<unknown>;
  /** Why a value may not be sent, in Swedish. */
  readonly validate?: ((value: Value) => string | undefined) | undefined;
  readonly normalise?: ((value: Value) => Value) | undefined;
}

export type CommitResult = 'unchanged' | 'saved' | 'failed';

/** A value on its way, and the edit it carries. */
interface Flight<Value> {
  readonly value: Value;
  readonly result: Promise<CommitResult>;
  /** The one it replaced. Its answer is old news when it arrives. */
  readonly replaced: Value | undefined;
  edit: number;
  /** What the server made of it, when that arrived before the answer did. */
  adopted: { readonly value: Value } | undefined;
}

export interface AutosaveField<Value> {
  readonly getState: () => AutosaveState<Value>;
  readonly subscribe: (listener: () => void) => () => void;
  readonly configure: (options: AutosaveOptions<Value>) => void;
  readonly adopt: (serverValue: Value) => void;
  readonly edit: (value: Value) => void;
  readonly markUnreadable: () => void;
  readonly commit: () => Promise<CommitResult>;
  /** Gives up what was typed. */
  readonly reset: () => void;
}

export function createAutosaveField<Value>(
  initialValue: Value,
  initialOptions: AutosaveOptions<Value>,
): AutosaveField<Value> {
  let options = initialOptions;
  let serverValue = initialValue;
  let edits = 0;
  let flight: Flight<Value> | null = null;
  let state: AutosaveState<Value> = {
    draft: initialValue,
    phase: 'clean',
    error: undefined,
    isUnreadable: false,
    canRetry: false,
    resets: 0,
  };
  const listeners = new Set<() => void>();

  function set(next: Partial<AutosaveState<Value>>): void {
    state = { ...state, error: undefined, canRetry: false, ...next };
    for (const listener of listeners) {
      listener();
    }
  }

  function fail(error?: string): CommitResult {
    set({ phase: 'failed', error });
    return 'failed';
  }

  function send(value: Value): Promise<CommitResult> {
    async function run(): Promise<CommitResult> {
      let error: string | undefined;
      try {
        await options.save(value);
        serverValue = sent.adopted?.value ?? value;
      } catch (caught) {
        error = caught instanceof Error ? caught.message : 'Kunde inte sparas.';
      }
      // An edit made while this was on its way decides for itself how it ends.
      const isCurrent = sent.edit === edits;
      if (flight === sent) {
        flight = null;
      }
      if (isCurrent) {
        set(
          error === undefined
            ? { phase: 'clean', draft: serverValue }
            : { phase: 'failed', error, canRetry: true },
        );
      }
      return error === undefined ? 'saved' : 'failed';
    }

    set({ phase: 'saving', draft: value });
    const sent: Flight<Value> = {
      value,
      replaced: flight?.value,
      edit: edits,
      adopted: undefined,
      // Started a moment later, so that `sent` exists when it is read above.
      result: Promise.resolve().then(run),
    };
    flight = sent;
    return sent.result;
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    configure: (next) => {
      options = next;
    },
    adopt: (value) => {
      serverValue = value;
      if (flight !== null && flight.replaced !== value) {
        flight.adopted = { value };
      }
      if (state.phase === 'clean' && state.draft !== value) {
        set({ draft: value });
      }
    },
    edit: (value) => {
      edits += 1;
      set({ draft: value, phase: 'dirty', isUnreadable: false });
    },
    markUnreadable: () => {
      edits += 1;
      set({ phase: 'dirty', isUnreadable: true });
    },
    commit: () => {
      if (state.phase === 'clean') {
        return Promise.resolve('unchanged');
      }
      if (state.isUnreadable) {
        return Promise.resolve(fail());
      }
      const value = options.normalise?.(state.draft) ?? state.draft;
      if (flight !== null && flight.value === value) {
        // Already on its way; its answer is this edit's answer too.
        flight.edit = edits;
        set({ phase: 'saving' });
        return flight.result;
      }
      // While something else is on its way, the server's value is about to
      // change, and going back to it is a change like any other.
      if (flight === null && value === serverValue) {
        set({ draft: value, phase: 'clean' });
        return Promise.resolve('unchanged');
      }
      const error = options.validate?.(value);
      return error === undefined ? send(value) : Promise.resolve(fail(error));
    },
    reset: () => {
      edits += 1;
      set({
        draft: serverValue,
        phase: 'clean',
        isUnreadable: false,
        resets: state.resets + 1,
      });
    },
  };
}
