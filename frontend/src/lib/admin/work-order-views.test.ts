import { describe, expect, it } from 'vitest';
import { parseWorkOrdersUrl } from './admin-urls';
import {
  activeView,
  extraFilters,
  viewTarget,
  withoutFilters,
  workOrderListParams,
} from './work-order-views';

const ME = 'user-me';

function url(params: Record<string, string> = {}) {
  return parseWorkOrdersUrl(params);
}

describe('the quick view of an address', () => {
  it.each([
    [{}, 'aktiva'],
    [{ assignedUserId: ME }, 'mina'],
    [{ assignedUserId: 'somebody-else' }, 'aktiva'],
    [{ status: 'AWAITING_PARTS' }, 'vantar'],
    [{ status: 'READY_FOR_PICKUP' }, 'klara'],
    [{ status: 'READY_FOR_PICKUP', assignedUserId: ME }, 'klara'],
    [{ status: 'ALL' }, 'alla'],
    [{ status: 'COMPLETED' }, null],
    [{ bookingId: 'b1' }, null],
  ])('of %j is %s', (params, view) => {
    expect(activeView(url(params), ME)).toBe(view);
  });
});

describe('choosing a quick view', () => {
  it('lets go of the mechanic when leaving Mina', () => {
    expect(viewTarget('vantar', url({ assignedUserId: ME }), ME)).toEqual({
      status: 'AWAITING_PARTS',
      assignedUserId: undefined,
    });
  });

  it('keeps a mechanic chosen as a filter', () => {
    expect(viewTarget('klara', url({ assignedUserId: 'kalle' }), ME)).toEqual({
      status: 'READY_FOR_PICKUP',
      assignedUserId: 'kalle',
    });
  });

  it('means me when it is Mina', () => {
    expect(viewTarget('mina', url({ status: 'ALL' }), ME)).toEqual({
      status: undefined,
      assignedUserId: ME,
    });
  });
});

describe('the filters beside the view', () => {
  it.each([
    [{}, []],
    [{ assignedUserId: ME }, []],
    [{ status: 'AWAITING_PARTS' }, []],
    [{ status: 'COMPLETED' }, ['status']],
    [{ assignedUserId: 'unassigned' }, ['mechanic']],
    [{ createdFrom: '2026-09-01', createdTo: '2026-09-30' }, ['created']],
    [
      {
        status: 'DRAFT',
        assignedUserId: 'kalle',
        createdTo: '2026-09-30',
      },
      ['status', 'mechanic', 'created'],
    ],
    [{ bookingId: 'b1', status: 'DRAFT' }, ['booking']],
  ])('of %j are %j', (params, filters) => {
    expect(extraFilters(url(params), ME)).toEqual(filters);
  });
});

describe('clearing the filters', () => {
  it.each([
    [{ status: 'ALL', assignedUserId: 'kalle' }, 'alla'],
    [{ assignedUserId: ME, createdFrom: '2026-09-01' }, 'mina'],
    [{ status: 'COMPLETED', createdTo: '2026-09-01' }, 'aktiva'],
  ])('of %j leaves %s', (params, view) => {
    const cleared = { ...url(params), ...withoutFilters(url(params), ME) };
    expect(activeView(cleared, ME)).toBe(view);
    expect(extraFilters(cleared, ME)).toEqual([]);
  });
});

describe('what the server is asked for', () => {
  it('is active work unless something else is chosen', () => {
    expect(workOrderListParams(url(), 25)).toEqual({
      limit: 25,
      status: 'ACTIVE',
    });
    expect(workOrderListParams(url({ status: 'ALL' }), 25)).toEqual({
      limit: 25,
    });
  });

  it('is every filter, and the page', () => {
    expect(
      workOrderListParams(
        url({
          status: 'COMPLETED',
          assignedUserId: 'kalle',
          createdFrom: '2026-09-01',
          createdTo: '2026-09-30',
          cursor: 'c1,c2',
        }),
        25,
      ),
    ).toEqual({
      limit: 25,
      status: 'COMPLETED',
      assignedUserId: 'kalle',
      createdFrom: '2026-09-01',
      createdTo: '2026-09-30',
      cursor: 'c2',
    });
  });

  it('is all orders of a booking, finished ones included', () => {
    expect(workOrderListParams(url({ bookingId: 'b1' }), 25)).toEqual({
      limit: 25,
      bookingId: 'b1',
    });
  });
});
