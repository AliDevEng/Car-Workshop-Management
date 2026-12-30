import { describe, expect, it } from 'vitest';
import { dashboardPath } from './dashboard';
import { queryKeys } from './keys';

describe('dashboardPath', () => {
  it('omits date when the backend should resolve today in Stockholm', () => {
    expect(dashboardPath(null, null)).toBe('/dashboard');
  });

  it('sends the selected workshop calendar date', () => {
    expect(dashboardPath('2026-09-13', null)).toBe(
      '/dashboard?date=2026-09-13',
    );
  });

  it('narrows the active work to one mechanic', () => {
    expect(dashboardPath(null, 'user-1')).toBe(
      '/dashboard?assignedUserId=user-1',
    );
    expect(dashboardPath('2026-09-13', 'user-1')).toBe(
      '/dashboard?date=2026-09-13&assignedUserId=user-1',
    );
  });
});

describe('dashboard query keys', () => {
  it('separates today from explicit dates, and one mechanic from all', () => {
    expect(queryKeys.dashboard(null, null)).toEqual([
      'dashboard',
      'today',
      'workshop',
    ]);
    expect(queryKeys.dashboard('2026-09-13', 'user-1')).toEqual([
      'dashboard',
      '2026-09-13',
      'user-1',
    ]);
  });
});
