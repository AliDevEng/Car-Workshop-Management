import { useQuery } from '@tanstack/react-query';
import { dashboardSchema, type Dashboard } from 'shared';
import { apiFetch } from './client';
import { queryKeys } from './keys';

/** `assignedUserId` narrows the active work orders; `null` is everyone's. */
export function dashboardPath(
  date: string | null,
  assignedUserId: string | null,
): string {
  const params = new URLSearchParams();
  if (date !== null) {
    params.set('date', date);
  }
  if (assignedUserId !== null) {
    params.set('assignedUserId', assignedUserId);
  }
  const query = params.toString();
  return query === '' ? '/dashboard' : `/dashboard?${query}`;
}

export function useDashboard(
  date: string | null,
  assignedUserId: string | null,
) {
  return useQuery({
    queryKey: queryKeys.dashboard(date, assignedUserId),
    queryFn: () =>
      apiFetch(dashboardPath(date, assignedUserId), dashboardSchema),
    staleTime: 15_000,
  });
}

export type { Dashboard };
