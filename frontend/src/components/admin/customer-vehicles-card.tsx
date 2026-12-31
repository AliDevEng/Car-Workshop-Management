'use client';

import { CarFrontIcon, ChevronRightIcon, PlusIcon } from 'lucide-react';
import Link from 'next/link';
import type { CustomerDetail } from 'shared';
import { CreateVehicleDialog } from '@/components/admin/create-vehicle-dialog';
import { EmptyState } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** The vehicles the customer owns today. */
export function CustomerVehiclesCard({
  customer,
}: {
  readonly customer: CustomerDetail;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Fordon</CardTitle>
        <CardAction>
          <CreateVehicleDialog
            customerId={customer.id}
            trigger={
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="text-sm"
              >
                <PlusIcon aria-hidden="true" />
                Lägg till fordon
              </Button>
            }
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        {customer.vehicles.length === 0 ? (
          <EmptyState
            inline
            icon={CarFrontIcon}
            message="Kunden äger inga fordon än."
          />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {customer.vehicles.map((vehicle) => (
              <li key={vehicle.id}>
                <Link
                  href={`/admin/fordon/${vehicle.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-sharp border border-border px-3 py-2 hover:bg-accent focus-visible:bg-accent"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium tabular-nums">
                      {vehicle.registrationNumberDisplay}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {vehicle.make} {vehicle.model}
                    </span>
                  </span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
