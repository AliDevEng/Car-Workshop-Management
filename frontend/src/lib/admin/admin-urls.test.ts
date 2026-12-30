import { describe, expect, it } from 'vitest';
import {
  bookingHref,
  bookingRequestHref,
  bookingsHref,
  dashboardSearch,
  defaultDashboardView,
  parseBookingsUrl,
  parseDashboardUrl,
  parseWorkOrdersUrl,
  workOrdersHref,
} from './admin-urls';

const TODAY = '2026-12-30';

function query(href: string): Record<string, string> {
  return Object.fromEntries(new URL(href, 'http://localhost').searchParams);
}

describe('the planning page', () => {
  it('opens on this week without parameters', () => {
    expect(parseBookingsUrl({}, TODAY)).toEqual({
      tab: 'vecka',
      tabWasRequested: false,
      date: TODAY,
      status: undefined,
      requestId: undefined,
    });
  });

  it.each(['vecka', 'dag', 'forfragningar'])('honours vy=%s', (vy) => {
    expect(parseBookingsUrl({ vy }, TODAY)).toMatchObject({
      tab: vy,
      tabWasRequested: true,
    });
  });

  it('opens an old date-only link on that day', () => {
    expect(parseBookingsUrl({ date: '2026-09-14' }, TODAY)).toMatchObject({
      tab: 'dag',
      tabWasRequested: false,
      date: '2026-09-14',
    });
  });

  it('keeps the date of an explicit week', () => {
    expect(
      parseBookingsUrl({ vy: 'vecka', date: '2026-09-14' }, TODAY),
    ).toMatchObject({ tab: 'vecka', date: '2026-09-14' });
  });

  it('reads the inbox filter and the selected request', () => {
    expect(
      parseBookingsUrl(
        { vy: 'forfragningar', status: 'REJECTED', requestId: 'r1' },
        TODAY,
      ),
    ).toMatchObject({ status: 'REJECTED', requestId: 'r1' });
  });

  it.each([
    [{ vy: 'månad' }, { tab: 'vecka', tabWasRequested: false }],
    [{ date: '2026-02-30' }, { tab: 'vecka', date: TODAY }],
    [{ date: '' }, { tab: 'vecka', date: TODAY }],
    [{ vy: 'forfragningar', status: 'NOPE' }, { status: undefined }],
    [{ vy: 'forfragningar', requestId: '' }, { requestId: undefined }],
  ])('ignores a value it does not know: %j', (params, expected) => {
    expect(parseBookingsUrl(params, TODAY)).toMatchObject(expected);
  });

  it('uses the first of a repeated parameter', () => {
    expect(
      parseBookingsUrl({ date: ['2026-09-14', '2026-09-15'] }, TODAY).date,
    ).toBe('2026-09-14');
  });

  it('writes links it can read back', () => {
    const href = bookingRequestHref('request-1');
    expect(parseBookingsUrl(query(href), TODAY)).toMatchObject({
      tab: 'forfragningar',
      status: 'PENDING',
      requestId: 'request-1',
    });
    expect(bookingsHref({ vy: 'dag', date: '2026-09-14' })).toBe(
      '/admin/bokningar?vy=dag&date=2026-09-14',
    );
    expect(bookingsHref()).toBe('/admin/bokningar');
  });
});

describe('a link to one booking', () => {
  it('opens a coming booking in the calendar', () => {
    expect(bookingHref({ id: 'b1', status: 'SCHEDULED' }, '2026-09-14')).toBe(
      '/admin/bokningar?date=2026-09-14#booking-b1',
    );
  });

  it.each(['IN_PROGRESS', 'DONE'] as const)(
    'opens the work orders of a booking that is %s',
    (status) => {
      expect(bookingHref({ id: 'b1', status }, '2026-09-14')).toBe(
        '/admin/arbetsordrar?bookingId=b1#booking-b1',
      );
    },
  );
});

describe('the work-order page', () => {
  it('has no filter without parameters', () => {
    expect(parseWorkOrdersUrl({})).toEqual({
      status: undefined,
      assignedUserId: undefined,
      bookingId: undefined,
    });
  });

  it('honours old status and booking links', () => {
    expect(parseWorkOrdersUrl({ status: 'AWAITING_PARTS' }).status).toBe(
      'AWAITING_PARTS',
    );
    expect(parseWorkOrdersUrl({ bookingId: 'b1' }).bookingId).toBe('b1');
  });

  it('ignores an unknown status and empty values', () => {
    expect(
      parseWorkOrdersUrl({ status: 'NOPE', assignedUserId: '', bookingId: '' }),
    ).toEqual({
      status: undefined,
      assignedUserId: undefined,
      bookingId: undefined,
    });
  });

  it('writes links it can read back', () => {
    const href = workOrdersHref({
      status: 'IN_PROGRESS',
      assignedUserId: 'unassigned',
    });
    expect(parseWorkOrdersUrl(query(href))).toMatchObject({
      status: 'IN_PROGRESS',
      assignedUserId: 'unassigned',
    });
    expect(workOrdersHref()).toBe('/admin/arbetsordrar');
  });
});

describe('the dashboard', () => {
  it('shows a mechanic their own work and an administrator the workshop', () => {
    expect(defaultDashboardView('MECHANIC')).toBe('mina');
    expect(defaultDashboardView('ADMIN')).toBe('verkstaden');
  });

  it('lets the address override the role in both directions', () => {
    expect(parseDashboardUrl({ vy: 'verkstaden' }, 'MECHANIC').view).toBe(
      'verkstaden',
    );
    expect(parseDashboardUrl({ vy: 'mina' }, 'ADMIN').view).toBe('mina');
    expect(parseDashboardUrl({ vy: 'nope' }, 'MECHANIC').view).toBe('mina');
  });

  it('reads a real date and ignores an impossible one', () => {
    expect(parseDashboardUrl({ date: '2026-09-14' }, 'ADMIN').date).toBe(
      '2026-09-14',
    );
    expect(parseDashboardUrl({ date: '2026-02-30' }, 'ADMIN').date).toBeNull();
  });

  it('leaves the defaults out of the address', () => {
    expect(dashboardSearch({ view: 'mina', date: null }, 'MECHANIC')).toBe('');
    expect(dashboardSearch({ view: 'mina', date: '2026-09-14' }, 'ADMIN')).toBe(
      '?vy=mina&date=2026-09-14',
    );
  });
});
