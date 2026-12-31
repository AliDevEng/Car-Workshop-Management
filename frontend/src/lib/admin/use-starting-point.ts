'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { CustomerDetail, VehicleDetail } from 'shared';
import {
  isErased,
  linkProblems,
  type LinkedRecord,
} from '@/lib/admin/starting-point';
import { ApiError } from '@/lib/api';
import { useCustomer } from '@/lib/api/customers';
import { useVehicle } from '@/lib/api/vehicles';

export interface StartingPoint {
  /** The customer asked for, or else the vehicle's owner. */
  readonly customer: CustomerDetail | null;
  readonly vehicle: VehicleDetail | null;
  /** Why it is not what the address asked for, in Swedish. */
  readonly problems: readonly string[];
}

function answer(id: string | null, query: UseQueryResult): LinkedRecord {
  if (id === null) {
    return 'NOT_ASKED';
  }
  if (query.data !== undefined) {
    return 'FOUND';
  }
  return query.error instanceof ApiError && query.error.code === 'NOT_FOUND'
    ? 'UNKNOWN'
    : 'UNREADABLE';
}

/** Until the read this mount asked for has answered. A copy from a page opened
 * earlier may name an owner the vehicle no longer has. */
function isReading(query: UseQueryResult): boolean {
  return query.isFetching && !query.isFetchedAfterMount;
}

/**
 * The records a form was started from, read from the server: an address says
 * which ones, and nothing about them (F13.8.3).
 *
 * `null` until they are read. After that the answer never changes, because a
 * form is standing on it: a later read must not take away what is being typed.
 */
export function useStartingPoint({
  customerId = null,
  vehicleId = null,
}: {
  readonly customerId?: string | null | undefined;
  readonly vehicleId?: string | null | undefined;
}): StartingPoint | null {
  const [settled, setSettled] = useState<StartingPoint | null>(null);
  const vehicleQuery = useVehicle(vehicleId);
  const wantedCustomerId = customerId ?? vehicleQuery.data?.customerId ?? null;
  const customerQuery = useCustomer(wantedCustomerId);

  if (settled !== null) {
    return settled;
  }
  if (isReading(vehicleQuery) || isReading(customerQuery)) {
    return null;
  }
  const customer = customerQuery.data ?? null;
  const isCustomerErased = customer !== null && isErased(customer);
  const start: StartingPoint = {
    customer: isCustomerErased ? null : customer,
    vehicle: vehicleQuery.data ?? null,
    problems: linkProblems({
      customer: answer(wantedCustomerId, customerQuery),
      vehicle: answer(vehicleId, vehicleQuery),
      isCustomerErased,
    }),
  };
  setSettled(start);
  return start;
}
