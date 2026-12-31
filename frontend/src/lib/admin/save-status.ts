import type { SavePhase } from './autosave-field';

/**
 * What a page may say about saving, from every field on it at once
 * (ADMIN_PANEL_REDESIGN.md §8.3).
 *
 * The worst news wins: a field that failed is never hidden by another one that
 * succeeded, and "everything is saved" needs every single one to agree.
 */

export interface SaveReport {
  readonly label: string;
  readonly phase: Exclude<SavePhase, 'clean'>;
  /** Absent when sending the same thing again cannot help. */
  readonly retry: (() => void) | undefined;
  /** Gives up what was typed. */
  readonly discard: () => void;
}

export type SaveSummary =
  | { readonly kind: 'saved' | 'saving' | 'offline' | 'unsaved' }
  | {
      readonly kind: 'failed';
      readonly labels: readonly string[];
      readonly retries: readonly (() => void)[];
    };

export function summariseSaves(
  reports: readonly SaveReport[],
  { isSending, isOnline }: { isSending: boolean; isOnline: boolean },
): SaveSummary {
  const failed = reports.filter((report) => report.phase === 'failed');
  if (failed.length > 0) {
    return {
      kind: 'failed',
      labels: failed.map((report) => report.label),
      retries: failed.flatMap((report) => report.retry ?? []),
    };
  }
  if (isSending || reports.some((report) => report.phase === 'saving')) {
    return { kind: isOnline ? 'saving' : 'offline' };
  }
  return { kind: reports.length === 0 ? 'saved' : 'unsaved' };
}

export function saveSummaryText(summary: SaveSummary): string {
  switch (summary.kind) {
    case 'saved':
      return 'Alla ändringar sparade';
    case 'saving':
      return 'Sparar …';
    case 'offline':
      return 'Ingen anslutning. Ändringarna är inte sparade än.';
    case 'unsaved':
      return 'Osparade ändringar';
    case 'failed':
      return summary.labels.length === 1
        ? `Inte sparat: ${summary.labels[0] ?? ''}`
        : `${String(summary.labels.length)} ändringar är inte sparade`;
  }
}
