'use client';

import { SettingsIcon } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { CompanyDetailsSection } from '@/components/admin/company-details-section';
import { useCurrentUser } from '@/components/admin/current-user';
import { StaffSection } from '@/components/admin/staff-section';
import { EmptyState } from '@/components/admin/states';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type SettingsTab = 'foretag' | 'personal';

function toTab(value: string | null): SettingsTab {
  return value === 'personal' ? 'personal' : 'foretag';
}

/**
 * The administrator's tabs. Both stay mounted, so switching tab never throws
 * away a half-edited form. The tab is kept in the URL with `replaceState`: it
 * is client state the server has nothing to render for.
 */
function AdminSettingsTabs() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<SettingsTab>(() =>
    toTab(searchParams.get('flik')),
  );

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = toTab(value);
        setTab(next);
        window.history.replaceState(null, '', `${pathname}?flik=${next}`);
      }}
    >
      <TabsList>
        <TabsTrigger value="foretag">Företagsuppgifter</TabsTrigger>
        <TabsTrigger value="personal">Personal</TabsTrigger>
      </TabsList>
      <TabsContent
        value="foretag"
        forceMount
        className="data-[state=inactive]:hidden"
      >
        <CompanyDetailsSection />
      </TabsContent>
      <TabsContent
        value="personal"
        forceMount
        className="data-[state=inactive]:hidden"
      >
        <StaffSection />
      </TabsContent>
    </Tabs>
  );
}

/**
 * The sections of `/admin/installningar` the signed-in user may use.
 *
 * Company details and staff accounts are `ADMIN`-only on the server; a mechanic
 * is not shown a tab whose every save would be refused. The sections still to
 * come (F11.3–F11.5, F11.7) are announced in the note below until they exist.
 */
export function SettingsContent() {
  const user = useCurrentUser();

  return (
    <div className="flex flex-col gap-6">
      {user.role === 'ADMIN' ? <AdminSettingsTabs /> : null}
      <div className="rounded-soft border border-border bg-card">
        <EmptyState
          inline
          className="px-4"
          icon={SettingsIcon}
          message="Serviceregler, partnerlänkar, checklistor och prisinställningar öppnas här när de är klara. Kontakta systemansvarig om något behöver ändras innan dess."
        />
      </div>
    </div>
  );
}
