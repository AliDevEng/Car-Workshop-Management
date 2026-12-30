import {
  SEARCH_RESULTS_PER_CATEGORY,
  type SearchResponse,
  type SearchResult,
} from 'shared';
import type { Database } from '../../lib/prisma.js';
import {
  DOCUMENT_NUMBER_PREFIXES,
  documentNumberPrefix,
} from '../../lib/document-numbering.js';
import { articleSearchWhere } from '../articles/repository.js';
import { customerSearchWhere } from '../customers/repository.js';
import { vehicleSearchWhere } from '../vehicles/repository.js';

/**
 * The one search box in the top bar (PROJECT_SPEC.md §6.3, B3.4, B4.6).
 *
 * Customers, vehicles and articles from one field, and work orders and quotes
 * by document number. Each category is capped so
 * one crowded kind cannot fill the list, and the result is a discriminated
 * union so the frontend's per-kind switch is exhaustive at compile time.
 *
 * The `WHERE` predicates are reused from the two repositories rather than
 * rebuilt here — the list endpoints and this box must agree on what "matches"
 * means, including the two-column phone rule (§8.2).
 */

/** `id` settles a tie, so the same search gives the same rows every time. */
const NEWEST_CHANGE_FIRST: { updatedAt?: 'desc'; id?: 'desc' }[] = [
  { updatedAt: 'desc' },
  { id: 'desc' },
];

const documentSubjectSelect = {
  customer: { select: { name: true } },
  vehicle: {
    select: { registrationNumberDisplay: true, make: true, model: true },
  },
} as const;

/**
 * By number only, never by description: an exact number or its beginning. A
 * draft has none and so is never found. Highest number first, which is unique
 * and therefore needs no second sort key.
 */
async function searchWorkOrders(
  db: Database,
  q: string,
): Promise<SearchResult[]> {
  const prefix = documentNumberPrefix(DOCUMENT_NUMBER_PREFIXES.WORK_ORDER, q);
  if (prefix === null) {
    return [];
  }
  const rows = await db.workOrder.findMany({
    where: { number: { startsWith: prefix } },
    select: { id: true, number: true, status: true, ...documentSubjectSelect },
    orderBy: { number: 'desc' },
    take: SEARCH_RESULTS_PER_CATEGORY,
  });

  return rows.flatMap((row): SearchResult[] =>
    row.number === null
      ? []
      : [
          {
            type: 'WORK_ORDER',
            id: row.id,
            number: row.number,
            status: row.status,
            registrationNumberDisplay: row.vehicle.registrationNumberDisplay,
            make: row.vehicle.make,
            model: row.vehicle.model,
            customerName: row.customer.name,
          },
        ],
  );
}

async function searchQuotes(db: Database, q: string): Promise<SearchResult[]> {
  const prefix = documentNumberPrefix(DOCUMENT_NUMBER_PREFIXES.QUOTE, q);
  if (prefix === null) {
    return [];
  }
  const rows = await db.quote.findMany({
    where: { number: { startsWith: prefix } },
    select: {
      id: true,
      workOrderId: true,
      number: true,
      revision: true,
      status: true,
      workOrder: { select: documentSubjectSelect },
    },
    orderBy: { number: 'desc' },
    take: SEARCH_RESULTS_PER_CATEGORY,
  });

  return rows.flatMap((row): SearchResult[] =>
    row.number === null
      ? []
      : [
          {
            type: 'QUOTE',
            id: row.id,
            workOrderId: row.workOrderId,
            number: row.number,
            revision: row.revision,
            status: row.status,
            registrationNumberDisplay:
              row.workOrder.vehicle.registrationNumberDisplay,
            customerName: row.workOrder.customer.name,
          },
        ],
  );
}

async function searchCustomers(
  db: Database,
  q: string,
): Promise<SearchResult[]> {
  const rows = await db.customer.findMany({
    where: { isActive: true, ...customerSearchWhere(q) },
    select: { id: true, name: true, type: true, phone: true },
    orderBy: NEWEST_CHANGE_FIRST,
    take: SEARCH_RESULTS_PER_CATEGORY,
  });

  return rows.map((row): SearchResult => ({
    type: 'CUSTOMER',
    id: row.id,
    name: row.name,
    customerType: row.type,
    phone: row.phone,
  }));
}

async function searchVehicles(
  db: Database,
  q: string,
): Promise<SearchResult[]> {
  const rows = await db.vehicle.findMany({
    where: vehicleSearchWhere(q),
    select: {
      id: true,
      registrationNumber: true,
      registrationNumberDisplay: true,
      make: true,
      model: true,
      customer: { select: { name: true } },
    },
    orderBy: NEWEST_CHANGE_FIRST,
    take: SEARCH_RESULTS_PER_CATEGORY,
  });

  return rows.map((row): SearchResult => ({
    type: 'VEHICLE',
    id: row.id,
    registrationNumber: row.registrationNumber,
    registrationNumberDisplay: row.registrationNumberDisplay,
    make: row.make,
    model: row.model,
    customerName: row.customer?.name ?? null,
  }));
}

async function searchArticles(
  db: Database,
  q: string,
): Promise<SearchResult[]> {
  const rows = await db.article.findMany({
    where: { isActive: true, ...articleSearchWhere(q) },
    select: { id: true, sku: true, name: true, unit: true },
    orderBy: NEWEST_CHANGE_FIRST,
    take: SEARCH_RESULTS_PER_CATEGORY,
  });

  return rows.map((row): SearchResult => ({
    type: 'ARTICLE',
    id: row.id,
    sku: row.sku,
    name: row.name,
    unit: row.unit,
  }));
}

export async function search(db: Database, q: string): Promise<SearchResponse> {
  const [workOrders, quotes, customers, vehicles, articles] = await Promise.all(
    [
      searchWorkOrders(db, q),
      searchQuotes(db, q),
      searchCustomers(db, q),
      searchVehicles(db, q),
      searchArticles(db, q),
    ],
  );

  // In the order of `SEARCH_RESULT_TYPES`, which explains it.
  return {
    query: q,
    results: [...workOrders, ...quotes, ...customers, ...vehicles, ...articles],
  };
}
