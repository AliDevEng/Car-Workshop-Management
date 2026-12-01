import type { Metadata } from 'next';
import { SettingsContent } from '@/components/admin/settings-content';
import { PageHeader } from '@/components/admin/page-header';

export const metadata: Metadata = { title: 'Inställningar' };

/**
 * F11 lands here one section at a time. Staff accounts (F11.2) are built;
 * workshop details, opening hours, service rules and partner links follow.
 */
export default function InstallningarPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[
          { label: 'Admin', href: '/admin' },
          { label: 'Inställningar' },
        ]}
        title="Inställningar"
        description="Personal, verkstadens uppgifter, öppettider, serviceregler och partnerlänkar."
      />
      <SettingsContent />
    </div>
  );
}
