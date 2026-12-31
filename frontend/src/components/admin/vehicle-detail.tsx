'use client';

import { CalendarPlusIcon, ClipboardPlusIcon, WrenchIcon } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import type { UpdateVehicleInput, VehicleDetail } from 'shared';
import { DetailLayout } from '@/components/admin/detail-layout';
import { MoreActions } from '@/components/admin/more-actions';
import { QueryError } from '@/components/admin/query-error';
import {
  ownerActionLabel,
  ReassignOwnerDialog,
} from '@/components/admin/reassign-owner-dialog';
import {
  BackLink,
  BELOW_RECORD_HEADER,
  headerButton,
  RecordHeader,
} from '@/components/admin/record-header';
import { ReservedSection } from '@/components/admin/reserved-section';
import {
  RetrySaves,
  SaveIndicator,
  SaveStatusProvider,
  useSaveSummary,
} from '@/components/admin/save-status';
import { DetailSkeleton } from '@/components/admin/states';
import { VehicleFields } from '@/components/admin/vehicle-fields';
import { VehicleOdometerCard } from '@/components/admin/vehicle-odometer-card';
import { VehiclePartnerLinks } from '@/components/admin/vehicle-partner-links';
import { VehicleSummary } from '@/components/admin/vehicle-summary';
import { VehicleWorkOrderHistory } from '@/components/admin/work-order-history';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { bookingsHref, workOrdersHref } from '@/lib/admin/admin-urls';
import { useUnsavedWarning } from '@/lib/admin/use-unsaved-warning';
import { queryKeys } from '@/lib/api/keys';
import { useRecordWrites } from '@/lib/api/record-writes';
import { useUpdateVehicle, useVehicle } from '@/lib/api/vehicles';
import { formatDate } from '@/lib/format/date';
import { cn } from '@/lib/utils';

export function VehicleDetailPage({
  vehicleId,
}: {
  readonly vehicleId: string;
}) {
  const { data, error, refetch } = useVehicle(vehicleId);

  // A vehicle already on screen stays there when a later read fails: taking
  // it away would take what somebody is typing with it.
  if (data !== undefined) {
    return (
      <SaveStatusProvider key={vehicleId}>
        <VehicleWorkspace vehicle={data} />
      </SaveStatusProvider>
    );
  }
  return error === null ? (
    <DetailSkeleton />
  ) : (
    <QueryError
      error={error}
      fallback="Fordonet kunde inte visas."
      onRetry={() => {
        void refetch();
      }}
    />
  );
}

function VehicleWorkspace({ vehicle }: { readonly vehicle: VehicleDetail }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [isChoosingOwner, setIsChoosingOwner] = useState(false);
  const updateVehicle = useUpdateVehicle(vehicle.id);
  const saves = useSaveSummary(
    useRecordWrites(queryKeys.vehicle(vehicle.id)) > 0,
  );
  useUnsavedWarning(saves.kind !== 'saved' && saves.kind !== 'saving');

  // A refusal reaches the field, which keeps what was typed and says why.
  async function save(patch: UpdateVehicleInput): Promise<void> {
    await updateVehicle.mutateAsync(patch);
  }
  function chooseOwner(): void {
    setIsChoosingOwner(true);
  }

  return (
    <div className={cn('flex flex-col gap-6', BELOW_RECORD_HEADER)}>
      <RecordHeader
        title={vehicle.registrationNumberDisplay}
        headingRef={headingRef}
        back={<BackLink label="Tillbaka till fordonen" href="/admin/fordon" />}
        saveStatus={<SaveIndicator summary={saves} />}
        actions={
          <>
            <RetrySaves summary={saves} />
            {/* The form reads who the owner is today, and asks when there is
                none (`useStartingPoint`). */}
            <Button asChild size="lg" className={headerButton()}>
              <Link href={workOrdersHref({ ny: true, vehicleId: vehicle.id })}>
                <ClipboardPlusIcon aria-hidden="true" />
                Ny arbetsorder
              </Link>
            </Button>
            <Button
              asChild
              variant="secondary"
              size="lg"
              className={headerButton()}
            >
              <Link href={bookingsHref({ ny: true, vehicleId: vehicle.id })}>
                <CalendarPlusIcon aria-hidden="true" />
                Ny bokning
              </Link>
            </Button>
            <MoreActions
              actions={[
                { label: ownerActionLabel(vehicle), onSelect: chooseOwner },
              ]}
            />
          </>
        }
      />

      <VehicleSummary vehicle={vehicle} onConnectOwner={chooseOwner} />

      <DetailLayout
        asideClassName="lg:top-14"
        main={
          <div className="flex flex-col gap-4">
            <VehicleWorkOrderHistory vehicleId={vehicle.id} />
            {/* Wired up in F11.6, on top of B9. The milestone ids stay in
                this comment rather than in the Swedish copy a user reads. */}
            <ReservedSection
              icon={WrenchIcon}
              title="Servicerekommendationer"
              message="Servicerekommendationer är under arbete. Förslagen och möjligheten att acceptera eller avfärda dem visas här när funktionen är klar."
            />
            <VehiclePartnerLinks
              registrationNumber={vehicle.registrationNumber}
            />
            <VehicleFields vehicle={vehicle} save={save} />
          </div>
        }
        aside={
          <div className="flex flex-col gap-4">
            <VehicleOdometerCard vehicle={vehicle} />
            <Card className="rounded-soft" size="sm">
              <CardHeader>
                <CardTitle className="text-xs text-muted-foreground">
                  Registrerad i systemet
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {formatDate(vehicle.createdAt)}
              </CardContent>
            </Card>
          </div>
        }
      />

      <ReassignOwnerDialog
        vehicle={vehicle}
        open={isChoosingOwner}
        onOpenChange={setIsChoosingOwner}
        returnFocusTo={headingRef}
      />
    </div>
  );
}
