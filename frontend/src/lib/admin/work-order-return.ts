import { idSchema } from 'shared';
import { z } from 'zod';

/**
 * Where in the order list somebody was when they opened an order, so that the
 * way back leads to the same filter, page and place (ADMIN_PANEL_REDESIGN.md
 * §8.1).
 *
 * Kept per browser tab and together with the user it belongs to: a workshop
 * tablet is shared, and the next person's list is not this one's. It holds
 * filters and ids, never a name.
 */

const STORAGE_KEY = 'mrauto.workOrderList';

const placeSchema = z.object({
  userId: idSchema,
  /** The query string, with its question mark, or empty. */
  search: z.string().regex(/^(\?.*)?$/),
  scrollTop: z.number().nonnegative(),
});
export type WorkOrderListPlace = z.infer<typeof placeSchema>;

type PlaceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function rememberListPlace(
  storage: PlaceStorage,
  place: WorkOrderListPlace,
): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(place));
  } catch {
    // Storage can be refused altogether. The way back is then the whole list.
  }
}

export function readListPlace(
  storage: PlaceStorage,
  userId: string,
): WorkOrderListPlace | null {
  try {
    const parsed = placeSchema.safeParse(
      JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null'),
    );
    return parsed.success && parsed.data.userId === userId ? parsed.data : null;
  } catch {
    return null;
  }
}
