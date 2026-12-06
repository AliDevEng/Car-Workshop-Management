import { AdminLoader } from '@/components/admin/admin-loader';

/**
 * Shown in the content area while an admin page is being fetched. The shell
 * (navigation rail, search) stays in place, so the app responds at once.
 */
export default function AdminLoading() {
  return <AdminLoader label="Laddar sidan" />;
}
