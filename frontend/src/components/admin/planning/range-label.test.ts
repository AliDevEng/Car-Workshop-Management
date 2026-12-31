import { describe, expect, it } from 'vitest';
import { rangeLabel } from './range-label';

describe('rangeLabel', () => {
  it.each([
    [['2027-01-04'], 'Måndag 4 januari 2027'],
    [['2027-01-04', '2027-01-10'], '4–10 januari 2027'],
    [['2027-01-28', '2027-02-03'], '28 januari–3 februari 2027'],
    [['2026-12-28', '2027-01-03'], '28 december 2026–3 januari 2027'],
    [[], ''],
  ])('says each part of %j once', (days, label) => {
    expect(rangeLabel(days)).toBe(label);
  });
});
