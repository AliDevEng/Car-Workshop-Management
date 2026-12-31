'use client';

import { ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import type { VehicleDetail } from 'shared';
import { PhoneLink } from '@/components/admin/booking/details-list';
import { NoValue, RecordSummary } from '@/components/admin/record-summary';
import { inspectionStatus } from '@/components/admin/status';
import { StatusBadge } from '@/components/admin/status-badge';
import { Button } from '@/components/ui/button';
import { formatDateOnly } from '@/lib/format/date';
import { formatOdometer } from '@/lib/format/odometer';

/** Which car, whose, how far it has gone and whether it may be driven. */
export function VehicleSummary({
  vehicle,
  onConnectOwner,
}: {
  readonly vehicle: VehicleDetail;
  readonly onConnectOwner: () => void;
}) {
  const { customer, modelYear, nextInspectionDueDate: due } = vehicle;
  return (
    <RecordSummary
      label="Översikt"
      items={[
        {
          label: 'Märke och modell',
          value: (
            <span className="font-medium">
              {vehicle.make} {vehicle.model}
              {modelYear === null ? '' : ` · ${String(modelYear)}`}
            </span>
          ),
        },
        {
          label: 'Ägare',
          value:
            customer === null ? (
              <>
                <NoValue>Ingen ägare</NoValue>
                <Button
                  type="button"
                  variant="link"
                  size="lg"
                  className="px-0 text-sm"
                  onClick={onConnectOwner}
                >
                  Koppla ägare
                </Button>
              </>
            ) : (
              <>
                <Link
                  href={`/admin/kunder/${customer.id}`}
                  className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
                >
                  {customer.name}
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-3.5 shrink-0"
                  />
                </Link>
                <PhoneLink phone={customer.phone} />
              </>
            ),
        },
        {
          label: 'Senaste mätarställning',
          value:
            vehicle.lastKnownOdometerKm === null ? (
              <NoValue>Ingen avläsning</NoValue>
            ) : (
              <span className="text-lg font-semibold tabular-nums">
                {formatOdometer(vehicle.lastKnownOdometerKm)}
              </span>
            ),
        },
        {
          label: 'Nästa besiktning',
          value: (
            <>
              <StatusBadge status={inspectionStatus(due)} />
              {due === null ? null : (
                <span className="mt-1 text-xs text-muted-foreground">
                  Senast {formatDateOnly(due)}
                </span>
              )}
            </>
          ),
        },
      ]}
    />
  );
}
