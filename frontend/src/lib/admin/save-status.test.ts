import { describe, expect, it } from 'vitest';
import {
  saveSummaryText,
  summariseSaves,
  type SaveReport,
} from './save-status';

const idle = { isSending: false, isOnline: true };
const report = (
  phase: SaveReport['phase'],
  label = 'Beskrivning',
): SaveReport => ({
  phase,
  label,
  retry: () => undefined,
  discard: () => undefined,
});

describe('what the page says about saving', () => {
  it('is that everything is saved only when nothing is left', () => {
    expect(saveSummaryText(summariseSaves([], idle))).toBe(
      'Alla ändringar sparade',
    );
    for (const phase of ['dirty', 'saving', 'failed'] as const) {
      expect(summariseSaves([report(phase)], idle).kind).not.toBe('saved');
    }
    expect(summariseSaves([], { ...idle, isSending: true }).kind).toBe(
      'saving',
    );
  });

  it('is what failed, whatever else went well', () => {
    const summary = summariseSaves(
      [report('saving'), report('failed', 'Antal'), report('dirty')],
      { ...idle, isSending: true },
    );
    expect(summary).toMatchObject({ kind: 'failed', labels: ['Antal'] });
    expect(saveSummaryText(summary)).toBe('Inte sparat: Antal');
    expect(
      saveSummaryText(
        summariseSaves([report('failed'), report('failed')], idle),
      ),
    ).toBe('2 ändringar är inte sparade');
  });

  it('does not promise that something is being saved without a connection', () => {
    expect(
      summariseSaves([report('saving')], { isSending: true, isOnline: false })
        .kind,
    ).toBe('offline');
  });

  it('offers to try again only what can succeed', () => {
    const summary = summariseSaves(
      [{ ...report('failed'), retry: undefined }, report('failed')],
      idle,
    );
    expect(summary.kind === 'failed' && summary.retries).toHaveLength(1);
  });
});
