import { describe, expect, it } from 'vitest';
import {
  bookingHref,
  bookingRequestHref,
  bookingsHref,
  bookingsTab,
  dashboardSearch,
  defaultDashboardView,
  parseBookingsUrl,
  parseDashboardUrl,
  parseWorkOrdersUrl,
  workOrdersHref,
} from './admin-urls';

function query(href: string): Record<string, string> {
  return Object.fromEntries(new URL(href, 'http://localhost').searchParams);
}

describe('the planning page', () => {
  it.each([
    [{}, 'vecka', 'lista'],
    [{ date: '2026-09-14' }, 'dag', 'lista'],
    [{ vy: 'vecka' }, 'vecka', 'vecka'],
    [{ vy: 'dag', date: '2026-09-14' }, 'dag', 'dag'],
    [{ vy: 'lista' }, 'lista', 'lista'],
    [{ vy: 'forfragningar' }, 'forfragningar', 'forfragningar'],
    [{ vy: 'månad' }, 'vecka', 'lista'],
  ])('shows %j as %s, and on a phone as %s', (params, wide, phone) => {
    const url = parseBookingsUrl(params);
    expect(bookingsTab(url, false)).toBe(wide);
    expect(bookingsTab(url, true)).toBe(phone);
  });

  it('reads the filters and what is open', () => {
    expect(
      parseBookingsUrl({
        vy: 'forfragningar',
        status: 'REJECTED',
        requestId: 'r1',
        assignedUserId: 'm1',
        bookingId: 'b1',
        ny: '1',
        customerId: 'c1',
        vehicleId: 'v1',
      }),
    ).toEqual({
      vy: 'forfragningar',
      date: undefined,
      status: 'REJECTED',
      requestId: 'r1',
      assignedUserId: 'm1',
      bookingId: 'b1',
      ny: true,
      customerId: 'c1',
      vehicleId: 'v1',
    });
    expect(parseBookingsUrl({ status: 'ALL' }).status).toBe('ALL');
  });

  it('ignores values it does not know', () => {
    expect(
      parseBookingsUrl({
        vy: 'månad',
        date: '2026-02-30',
        status: 'NOPE',
        requestId: '',
        ny: 'ja',
      }),
    ).toMatchObject({
      vy: undefined,
      date: undefined,
      status: undefined,
      requestId: undefined,
      ny: false,
    });
  });

  it('uses the first of a repeated parameter', () => {
    expect(parseBookingsUrl({ date: ['2026-09-14', '2026-09-15'] }).date).toBe(
      '2026-09-14',
    );
  });

  it('writes links it can read back', () => {
    expect(
      parseBookingsUrl(query(bookingRequestHref('request-1'))),
    ).toMatchObject({
      vy: 'forfragningar',
      status: 'PENDING',
      requestId: 'request-1',
    });
    expect(
      parseBookingsUrl(query(bookingsHref({ ny: true, customerId: 'c1' }))),
    ).toMatchObject({ ny: true, customerId: 'c1' });
    expect(bookingsHref({ vy: 'dag', date: '2026-09-14' })).toBe(
      '/admin/bokningar?vy=dag&date=2026-09-14',
    );
    expect(bookingsHref({ ny: false })).toBe('/admin/bokningar');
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
