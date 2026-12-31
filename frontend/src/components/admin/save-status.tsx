'use client';

import { CheckIcon, CircleAlertIcon, LoaderCircleIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  saveSummaryText,
  summariseSaves,
  type SaveReport,
  type SaveSummary,
} from '@/lib/admin/save-status';
import { Button } from '@/components/ui/button';
import { useIsOnline } from '@/lib/admin/use-is-online';
import { cn } from '@/lib/utils';

/** Every field on the page that is not saved, by the field's own id. */
export interface SaveReports {
  readonly set: (id: string, report: SaveReport | null) => void;
  readonly getAll: () => readonly SaveReport[];
  readonly subscribe: (listener: () => void) => () => void;
}

function createSaveReports(): SaveReports {
  const reports = new Map<string, SaveReport>();
  const listeners = new Set<() => void>();
  let all: readonly SaveReport[] = [];
  return {
    set: (id, report) => {
      if (report === null) {
        if (!reports.delete(id)) {
          return;
        }
      } else {
        reports.set(id, report);
      }
      all = [...reports.values()];
      for (const listener of listeners) {
        listener();
      }
    },
    getAll: () => all,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const NOTHING: readonly SaveReport[] = [];
const SaveReportsContext = createContext<SaveReports | null>(null);

/** Collects what the fields inside it report about being saved. */
export function SaveStatusProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const [reports] = useState(createSaveReports);
  return <SaveReportsContext value={reports}>{children}</SaveReportsContext>;
}

/** `null` on a page that does not say anything about all of its fields. */
export function useSaveReports(): SaveReports | null {
  return useContext(SaveReportsContext);
}

/** `isSending`: something without a field of its own is being saved too. */
export function useSaveSummary(isSending: boolean): SaveSummary {
  const reports = useContext(SaveReportsContext);
  const all = useSyncExternalStore(
    reports?.subscribe ?? (() => () => undefined),
    reports?.getAll ?? (() => NOTHING),
    () => NOTHING,
  );
  return summariseSaves(all, { isSending, isOnline: useIsOnline() });
}

export function SaveIndicator({ summary }: { readonly summary: SaveSummary }) {
  const text = saveSummaryText(summary);
  const isProblem = summary.kind === 'failed' || summary.kind === 'offline';
  return (
    <p
      role="status"
      title={text}
      className={cn(
        'flex items-center gap-1 text-xs text-muted-foreground',
        isProblem && 'font-medium text-destructive',
      )}
    >
      {isProblem ? (
        <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
      ) : null}
      {summary.kind === 'saving' ? (
        <LoaderCircleIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 motion-safe:animate-spin"
        />
      ) : null}
      {summary.kind === 'saved' ? (
        <CheckIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-status-moss"
        />
      ) : null}
      <span className="truncate">{text}</span>
    </p>
  );
}

/** Sends everything that was lost again. Absent when that cannot help. */
export function RetrySaves({ summary }: { readonly summary: SaveSummary }) {
  return summary.kind !== 'failed' || summary.retries.length === 0 ? null : (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className="text-sm"
      onClick={() => {
        for (const retry of summary.retries) {
          retry();
        }
      }}
    >
      Försök igen
    </Button>
  );
}
