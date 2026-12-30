import { WorkOrderListPage } from '@/components/admin/work-order-list';
import { parseWorkOrdersUrl } from '@/lib/admin/admin-urls';
import type { AdminSearchParams } from '@/lib/admin/search-params';

export default async function ArbetsordrarPage({
  searchParams,
}: {
  readonly searchParams: Promise<AdminSearchParams>;
}) {
  const { status, assignedUserId, bookingId } = parseWorkOrdersUrl(
    await searchParams,
  );

  return (
    <WorkOrderListPage
      {...(status === undefined ? {} : { initialStatus: status })}
      {...(assignedUserId === undefined
        ? {}
        : { initialAssignedUserId: assignedUserId })}
      {...(bookingId === undefined ? {} : { initialBookingId: bookingId })}
    />
  );
}
