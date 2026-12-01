import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  paginatedResponseSchema,
  userRosterResponseSchema,
  userSchema,
  type CreateUserInput,
  type UpdateUserInput,
  type User,
  type UserSummary,
} from 'shared';
import { apiFetch } from './client';
import { queryKeys } from './keys';

const userListResponseSchema = paginatedResponseSchema(userSchema);

/**
 * Every active user, for a booking's mechanic-assignment picker (F8.2.2).
 * `/api/users/roster` is `authenticated`, not `ADMIN`-only like the rest of
 * user management below — assigning a colleague to a job is an everyday task
 * for a `MECHANIC`, not staff administration.
 */
export function useUserRoster() {
  return useQuery({
    queryKey: queryKeys.userRoster(),
    queryFn: () => apiFetch('/users/roster', userRosterResponseSchema),
    // The staff list changes rarely; there is no reason to refetch it on
    // every calendar navigation the way bookings themselves are.
    staleTime: 5 * 60_000,
  });
}

/**
 * Every staff account, active or not (F11.2.1). `ADMIN`-only on the server.
 *
 * One page of the API's maximum rather than a paginated table: a workshop
 * has a handful of staff, and a cursor control under three rows would be
 * furniture.
 */
export function useUsers(options?: { readonly enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.users(),
    queryFn: () => apiFetch('/users?limit=100', userListResponseSchema),
    enabled: options?.enabled ?? true,
  });
}

/**
 * The list and the roster share the `users` root, so one invalidation keeps
 * both current — a new mechanic appears in the booking picker at once.
 */
async function invalidateUserQueries(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.usersRoot() });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) =>
      apiFetch('/users', userSchema, { method: 'POST', body: input }),
    onSuccess: async () => {
      await invalidateUserQueries(queryClient);
    },
  });
}

export function useUpdateUser(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateUserInput) =>
      apiFetch(`/users/${id}`, userSchema, { method: 'PATCH', body: input }),
    onSuccess: async () => {
      await invalidateUserQueries(queryClient);
    },
  });
}

/** Deactivation, never deletion (§4.3) — and it ends that user's sessions. */
export function useSetUserActive(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (isActive: boolean) =>
      apiFetch(
        `/users/${id}/${isActive ? 'reactivate' : 'deactivate'}`,
        userSchema,
        { method: 'POST' },
      ),
    onSuccess: async () => {
      await invalidateUserQueries(queryClient);
    },
  });
}

export type { User, UserSummary };
