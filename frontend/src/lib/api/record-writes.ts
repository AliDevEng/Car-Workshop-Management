import { useIsMutating, type QueryKey } from '@tanstack/react-query';

/**
 * What every write to one record has in common.
 *
 * They run one after the other. Two fields left in quick succession would
 * otherwise be answered in any order, and the older answer could put the older
 * value back on the screen. The shared key is how the page knows that
 * something is being saved.
 */
export function recordWrite(record: QueryKey) {
  return {
    mutationKey: record,
    scope: { id: JSON.stringify(record) },
  } as const;
}

/** How many writes to it are on their way or waiting for their turn. */
export function useRecordWrites(record: QueryKey): number {
  return useIsMutating({ mutationKey: record });
}
