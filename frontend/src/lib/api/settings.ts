import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { settingsResponseSchema, type UpdateSettingsInput } from 'shared';
import { apiFetch } from './client';
import { queryKeys } from './keys';

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings(),
    queryFn: () => apiFetch('/settings', settingsResponseSchema),
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) =>
      apiFetch('/settings', settingsResponseSchema, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.settings(), settings);
    },
  });
}
