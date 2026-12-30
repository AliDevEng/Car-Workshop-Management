import type { SearchResult } from 'shared';
import { describe, expect, it } from 'vitest';
import {
  groupSearchResults,
  searchResultDescription,
  searchResultHref,
  searchResultTitle,
} from './search-results';

const order: SearchResult = {
  type: 'WORK_ORDER',
  id: '01900000-0000-7000-8000-000000000001',
  number: 'AO-2026-0001',
  status: 'IN_PROGRESS',
  registrationNumberDisplay: 'ABC 12A',
  make: 'Volvo',
  model: 'V70',
  customerName: 'Cecilia Karlsson',
};
const quote: SearchResult = {
  type: 'QUOTE',
  id: '01900000-0000-7000-8000-000000000002',
  workOrderId: order.id,
  number: 'OF-2026-0004',
  revision: 2,
  status: 'SENT',
  registrationNumberDisplay: 'ABC 12A',
  customerName: 'Cecilia Karlsson',
};
const vehicle: SearchResult = {
  type: 'VEHICLE',
  id: '01900000-0000-7000-8000-000000000003',
  registrationNumber: 'ABC12A',
  registrationNumberDisplay: 'ABC 12A',
  make: 'Volvo',
  model: 'V70',
  customerName: null,
};

describe('search results', () => {
  it('opens a quote under the order it belongs to', () => {
    expect(searchResultHref(order)).toBe(`/admin/arbetsordrar/${order.id}`);
    expect(searchResultHref(quote)).toBe(
      `/admin/arbetsordrar/${order.id}/offerter/${quote.id}`,
    );
  });

  it('identifies an order by number, car and customer', () => {
    expect(searchResultTitle(order)).toBe('AO-2026-0001');
    expect(searchResultDescription(order)).toBe(
      'ABC 12A · Volvo V70 · Cecilia Karlsson',
    );
  });

  it('names the version of a quote', () => {
    expect(searchResultTitle(quote)).toBe('OF-2026-0004 · version 2');
    expect(searchResultDescription(quote)).toBe('ABC 12A · Cecilia Karlsson');
  });

  it('leaves out an owner the car does not have', () => {
    expect(searchResultDescription(vehicle)).toBe('Volvo V70');
  });

  it('groups in the shared order and counts rows across groups', () => {
    const groups = groupSearchResults([vehicle, quote, order]);
    expect(groups.map(({ type, offset }) => [type, offset])).toEqual([
      ['WORK_ORDER', 0],
      ['QUOTE', 1],
      ['VEHICLE', 2],
    ]);
  });
});
