import { describe, expect, it } from 'vitest';
import { formatFirstName, formatShortName } from './person-name';

describe('formatFirstName', () => {
  it('keeps the first name only', () => {
    expect(formatFirstName('Mohammad Rezai')).toBe('Mohammad');
  });

  it('returns a single-word name whole', () => {
    expect(formatFirstName('Ali')).toBe('Ali');
  });

  it('survives stray whitespace', () => {
    expect(formatFirstName('  Åsa   Öberg  ')).toBe('Åsa');
  });

  it('returns an empty string for an empty name', () => {
    expect(formatFirstName('   ')).toBe('');
  });
});

describe('formatShortName', () => {
  it('abbreviates the family name to an initial', () => {
    expect(formatShortName('Mohammad Rezai')).toBe('Mohammad R.');
  });

  it('takes the initial from the last part, not the middle name', () => {
    expect(formatShortName('Åsa Maria Öberg')).toBe('Åsa Ö.');
  });

  it('keeps a hyphenated first name intact', () => {
    expect(formatShortName('Anna-Lena Ek')).toBe('Anna-Lena E.');
  });

  it('returns a single-word name whole, with no stray full stop', () => {
    expect(formatShortName('Ali')).toBe('Ali');
  });

  it('uppercases the initial of a lowercase family name', () => {
    expect(formatShortName('jan von trier')).toBe('jan T.');
  });

  it('returns an empty string for an empty name', () => {
    expect(formatShortName('')).toBe('');
  });
});
