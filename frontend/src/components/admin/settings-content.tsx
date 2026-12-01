'use client';

import { SettingsIcon } from 'lucide-react';
import { useCurrentUser } from '@/components/admin/current-user';
import { StaffSection } from '@/components/admin/staff-section';
import { EmptyState } from '@/components/admin/states';

/**
 * The sections of `/admin/installningar` the signed-in user may use.
 *
 * Staff accounts are `ADMIN`-only on the server; a mechanic is not shown a
 * section whose every request would be refused. The sections still to come
 * (F11.1, F11.3–F11.5) are announced in the note below until they exist.
 */
export function SettingsContent() {
  const user = useCurrentUser();

  return (
    <div className="flex flex-col gap-6">
      {user.role === 'ADMIN' ? <StaffSection /> : null}
      <div className="rounded-soft border border-border bg-card">
        <EmptyState
          inline
          className="px-4"
          icon={SettingsIcon}
          message="Verkstadens uppgifter, öppettider, serviceregler och partnerlänkar öppnas här när de är klara. Kontakta systemansvarig om något behöver ändras innan dess."
        />
      </div>
    </div>
  );
}
