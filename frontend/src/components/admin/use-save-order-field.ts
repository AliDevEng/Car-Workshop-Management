'use client';

import type { UpdateWorkOrderInput, WorkOrderDetail } from 'shared';
import { isConflictError } from '@/components/admin/conflict';
import { notifyWarning } from '@/components/admin/notify';
import type { WorkOrderConflictChange } from '@/components/admin/work-order-conflict-dialog';
import { useUpdateWorkOrder } from '@/lib/api/work-orders';

export type SaveOrderField = (
  patch: Omit<UpdateWorkOrderInput, 'version'>,
  change: WorkOrderConflictChange,
) => Promise<void>;

/**
 * Every write to an order's own fields in one place: it carries the `version`
 * on screen (F9.6.1), shows the backend's warnings (a low odometer reading),
 * and says when somebody else has changed the order. It rejects when nothing
 * was saved, and the field keeps what was typed.
 */
export function useSaveOrderField(
  { id, version }: Pick<WorkOrderDetail, 'id' | 'version'>,
  onConflict: (change: WorkOrderConflictChange) => void,
): SaveOrderField {
  const { mutateAsync } = useUpdateWorkOrder(id);
  return async (patch, change) => {
    try {
      const { warnings } = await mutateAsync({ ...patch, version });
      warnings.forEach((warning) => {
        notifyWarning(warning);
      });
    } catch (error) {
      if (isConflictError(error)) {
        onConflict(change);
      }
      throw error;
    }
  };
}
