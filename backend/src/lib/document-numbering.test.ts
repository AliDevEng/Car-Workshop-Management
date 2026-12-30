import { describe, expect, it } from 'vitest';
import { documentNumberPrefix } from './document-numbering.js';

describe('documentNumberPrefix', () => {
  it.each([
    ['AO-2026-0042', 'AO-2026-0042'],
    ['ao 2026 0042', 'AO-2026-0042'],
    ['ao20260042', 'AO-2026-0042'],
    ['AO-2026-00', 'AO-2026-00'],
    ['AO-2026-', 'AO-2026'],
    ['ao2', 'AO-2'],
  ])('reads %s as %s', (typed, expected) => {
    expect(documentNumberPrefix('AO', typed)).toBe(expected);
  });

  it.each([
    'AO',
    'AO-',
    'OF-2026-0042',
    'AO-2026-00421',
    'AO-2026-00%',
    'AOB 123',
    'xAO-2026',
    '2026-0042',
    '',
  ])('does not take "%s" for a work-order number', (typed) => {
    expect(documentNumberPrefix('AO', typed)).toBeNull();
  });
});
