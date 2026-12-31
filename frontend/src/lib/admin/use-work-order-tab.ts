'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import {
  parseWorkOrderTab,
  workOrderTabSearch,
  type WorkOrderTab,
} from '@/lib/admin/admin-urls';

/** The open tab, which is part of the address so that it can be linked to. */
export function useWorkOrderTab() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return {
    tab: parseWorkOrderTab(Object.fromEntries(searchParams)),
    showTab: (tab: WorkOrderTab): void => {
      // Replaced, so that Back leaves the order; shallow, so that nothing on
      // the page is rendered anew.
      window.history.replaceState(
        null,
        '',
        `${pathname}${workOrderTabSearch(tab)}`,
      );
    },
  };
}
