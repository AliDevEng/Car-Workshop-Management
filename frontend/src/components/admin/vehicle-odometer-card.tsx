'use client';

import type { VehicleDetail } from 'shared';
import { OdometerSparkline } from '@/components/admin/odometer-sparkline';
import { QueryError } from '@/components/admin/query-error';
import { RecordOdometerReadingDialog } from '@/components/admin/record-odometer-reading-dialog';
import { TableSkeleton } from '@/components/admin/states';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useOdometerReadings } from '@/lib/api/vehicles';
import { formatDate } from '@/lib/format/date';
import { formatOdometer } from '@/lib/format/odometer';

const SHOWN_READINGS = 5;

/** How the odometer has moved. They belong to the vehicle, whoever owns it. */
export function VehicleOdometerCard({
  vehicle,
}: {
  readonly vehicle: VehicleDetail;
}) {
  const query = useOdometerReadings(vehicle.id);
  const readings = query.data?.data;
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Mätarställning</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {readings === undefined ? (
          query.error === null ? (
            <TableSkeleton rows={3} columns={2} />
          ) : (
            <QueryError
              error={query.error}
              fallback="Avläsningarna kunde inte visas."
              onRetry={() => {
                void query.refetch();
              }}
            />
          )
        ) : readings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Inga avläsningar är registrerade än.
          </p>
        ) : (
          <>
            <OdometerSparkline
              readingsOldestFirst={readings
                .toSorted((a, b) => a.readAt.localeCompare(b.readAt))
                .map((reading) => reading.km)}
            />
            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
              {readings.slice(0, SHOWN_READINGS).map((reading) => (
                <li key={reading.id} className="flex justify-between gap-2">
                  <span className="tabular-nums">
                    {formatDate(reading.readAt)}
                  </span>
                  <span className="tabular-nums">
                    {formatOdometer(reading.km)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <RecordOdometerReadingDialog
          vehicleId={vehicle.id}
          currentKm={vehicle.lastKnownOdometerKm}
        />
      </CardContent>
    </Card>
  );
}
