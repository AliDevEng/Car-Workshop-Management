import { describe, expect, it } from 'vitest';
import type { WorkOrderActivityEntry } from 'shared';
import { activityText } from './work-order-activity';

const base = { id: 'a1', at: '2026-12-31T09:00:00.000Z', user: null };

describe('what happened to a work order', () => {
  it.each<[WorkOrderActivityEntry, string]>([
    [{ ...base, type: 'CREATED' }, 'Skapade arbetsordern'],
    [
      { ...base, type: 'UPDATED', fields: ['description'] },
      'Ändrade beskrivningen',
    ],
    [
      {
        ...base,
        type: 'UPDATED',
        fields: ['description', 'odometerKmIn', 'internalNote'],
      },
      'Ändrade beskrivningen, mätarställningen in och den interna anteckningen',
    ],
    [{ ...base, type: 'UPDATED', fields: [] }, 'Sparade arbetsordern'],
    [
      {
        ...base,
        type: 'STATUS_CHANGED',
        from: 'DRAFT',
        to: 'COMPLETED',
      },
      'Ändrade status från Utkast till Slutförd',
    ],
    [{ ...base, type: 'LINES_REORDERED' }, 'Ändrade radernas ordning'],
    [
      { ...base, type: 'LINE_ADDED', description: 'Oljebyte' },
      'Lade till raden ”Oljebyte”',
    ],
    [
      {
        ...base,
        type: 'LINE_UPDATED',
        description: 'Oljebyte',
        fields: ['quantity', 'unitPriceOre'],
      },
      'Ändrade antalet och priset på raden ”Oljebyte”',
    ],
    [{ ...base, type: 'LINE_REMOVED', description: null }, 'Tog bort en rad'],
  ])('%j', (entry, text) => {
    expect(activityText(entry)).toBe(text);
  });
});
