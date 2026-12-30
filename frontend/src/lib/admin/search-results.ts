import {
  SEARCH_RESULT_TYPES,
  type SearchResult,
  type SearchResultType,
} from 'shared';

/** How a hit in the global search reads, and where it leads. */

export function searchResultHref(result: SearchResult): string {
  switch (result.type) {
    case 'WORK_ORDER':
      return `/admin/arbetsordrar/${result.id}`;
    case 'QUOTE':
      return `/admin/arbetsordrar/${result.workOrderId}/offerter/${result.id}`;
    case 'CUSTOMER':
      return `/admin/kunder/${result.id}`;
    case 'VEHICLE':
      return `/admin/fordon/${result.id}`;
    case 'ARTICLE':
      return `/admin/lager/${result.id}`;
  }
}

export function searchResultTitle(result: SearchResult): string {
  switch (result.type) {
    case 'WORK_ORDER':
      return result.number;
    case 'QUOTE':
      return `${result.number} · version ${String(result.revision)}`;
    case 'VEHICLE':
      return result.registrationNumberDisplay;
    case 'CUSTOMER':
    case 'ARTICLE':
      return result.name;
  }
}

export function searchResultDescription(result: SearchResult): string {
  switch (result.type) {
    case 'WORK_ORDER':
      return `${result.registrationNumberDisplay} · ${result.make} ${result.model} · ${result.customerName}`;
    case 'QUOTE':
      return `${result.registrationNumberDisplay} · ${result.customerName}`;
    case 'CUSTOMER':
      return result.phone;
    case 'VEHICLE':
      return `${result.make} ${result.model}${
        result.customerName === null ? '' : ` · ${result.customerName}`
      }`;
    case 'ARTICLE':
      return result.sku;
  }
}

export interface SearchResultGroup {
  readonly type: SearchResultType;
  readonly results: readonly SearchResult[];
  /** Rows in the groups above, so a row has one index in the whole list. */
  readonly offset: number;
}

/** The groups that have something in them, in the shared order. */
export function groupSearchResults(
  results: readonly SearchResult[],
): readonly SearchResultGroup[] {
  const groups: SearchResultGroup[] = [];
  let offset = 0;
  for (const type of SEARCH_RESULT_TYPES) {
    const matching = results.filter((result) => result.type === type);
    if (matching.length > 0) {
      groups.push({ type, results: matching, offset });
      offset += matching.length;
    }
  }
  return groups;
}
