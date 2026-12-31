'use client';

import type { WorkOrderDetail } from 'shared';
import type { SaveOrderField } from '@/components/admin/use-save-order-field';
import { OdometerInput } from '@/components/form/odometer-input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAutosaveField } from '@/lib/admin/use-autosave-field';
import { useUserRoster } from '@/lib/api/users';
import { formatOdometer } from '@/lib/format/odometer';

/** The fields of an order that are not plain text. Each saves itself. */

function OdometerField({
  title,
  label,
  km,
  isLocked,
  save,
}: {
  readonly title: string;
  readonly label: string;
  readonly km: number | null;
  readonly isLocked: boolean;
  readonly save: (label: string, km: number | null) => Promise<void>;
}) {
  const field = useAutosaveField<number | null>({
    label,
    value: km,
    save: (next) => save(label, next),
    isLocked,
  });
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{title}</span>
      <OdometerInput
        key={field.resets}
        aria-label={label}
        value={field.draft}
        disabled={isLocked}
        aria-invalid={field.phase === 'failed'}
        onChange={field.edit}
        onUnreadable={field.markUnreadable}
        onBlur={() => {
          void field.commit();
        }}
        optional
      />
      <FieldError>{field.error}</FieldError>
    </div>
  );
}

const readingText = (km: number | null): string =>
  km === null ? 'Tom' : formatOdometer(km);

export function WorkOrderOdometerCard({
  workOrder,
  isLocked,
  saveField,
}: {
  readonly workOrder: WorkOrderDetail;
  readonly isLocked: boolean;
  readonly saveField: SaveOrderField;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Mätarställning</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <OdometerField
          title="In"
          label="Mätarställning in"
          km={workOrder.odometerKmIn}
          isLocked={isLocked}
          save={(label, km) =>
            saveField({ odometerKmIn: km }, { label, value: readingText(km) })
          }
        />
        <OdometerField
          title="Ut"
          label="Mätarställning ut"
          km={workOrder.odometerKmOut}
          isLocked={isLocked}
          save={(label, km) =>
            saveField({ odometerKmOut: km }, { label, value: readingText(km) })
          }
        />
      </CardContent>
    </Card>
  );
}

const UNASSIGNED = 'UNASSIGNED';

export function WorkOrderMechanicCard({
  workOrder,
  isLocked,
  saveField,
}: {
  readonly workOrder: WorkOrderDetail;
  readonly isLocked: boolean;
  readonly saveField: SaveOrderField;
}) {
  const roster = useUserRoster().data?.data ?? [];
  const label = 'Mekaniker';
  const field = useAutosaveField<string | null>({
    label,
    value: workOrder.assignedUserId,
    save: (assignedUserId) =>
      saveField(
        { assignedUserId },
        {
          label,
          value:
            assignedUserId === null
              ? 'Ej tilldelad'
              : (roster.find((user) => user.id === assignedUserId)?.name ??
                'Vald mekaniker'),
        },
      ),
    isLocked,
  });
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>{label}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5">
        <Select
          value={field.draft ?? UNASSIGNED}
          disabled={isLocked}
          onValueChange={(next: string) => {
            field.edit(next === UNASSIGNED ? null : next);
            void field.commit();
          }}
        >
          <SelectTrigger
            className="w-full"
            aria-label={label}
            aria-invalid={field.phase === 'failed'}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED}>Ej tilldelad</SelectItem>
            {roster.map((user) => (
              <SelectItem key={user.id} value={user.id}>
                {user.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError>{field.error}</FieldError>
      </CardContent>
    </Card>
  );
}
