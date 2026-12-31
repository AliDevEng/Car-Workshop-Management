'use client';

import {
  nameSchema,
  shortTextSchema,
  type UpdateVehicleInput,
  type VehicleDetail,
} from 'shared';
import { FieldGrid, FieldGridFull } from '@/components/admin/field-grid';
import { InlineField } from '@/components/admin/inline-field';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  orNull,
  schemaValidator,
  validateModelYear,
  validateVin,
} from '@/lib/admin/validators';

const validateName = schemaValidator(nameSchema);
const validateText = schemaValidator(shortTextSchema);

/** Rejects when nothing was saved. The field then keeps what was typed. */
export type SaveVehicle = (patch: UpdateVehicleInput) => Promise<void>;

/**
 * Everything about the vehicle that is entered by hand (§7.1). Each field saves
 * itself. Only the make and the model may not be cleared (§4.2).
 */
export function VehicleFields({
  vehicle,
  save,
}: {
  readonly vehicle: VehicleDetail;
  readonly save: SaveVehicle;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Fordonsuppgifter</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGrid>
          <InlineField
            label="Märke"
            required
            undoable
            validate={validateName}
            value={vehicle.make}
            onSave={(make) => save({ make })}
          />
          <InlineField
            label="Modell"
            required
            undoable
            validate={validateName}
            value={vehicle.model}
            onSave={(model) => save({ model })}
          />
          <InlineField
            label="Variant"
            undoable
            validate={validateText}
            value={vehicle.variant ?? ''}
            onSave={(value) => save({ variant: orNull(value) })}
            placeholder="T.ex. R-Design"
          />
          <InlineField
            label="Modellår"
            inputMode="numeric"
            undoable
            validate={validateModelYear}
            value={vehicle.modelYear === null ? '' : String(vehicle.modelYear)}
            onSave={(value) =>
              save({ modelYear: value === '' ? null : Number(value) })
            }
          />
          <FieldGridFull>
            <InlineField
              label="Chassinummer (VIN)"
              undoable
              validate={validateVin}
              value={vehicle.vin ?? ''}
              onSave={(value) => save({ vin: orNull(value) })}
            />
          </FieldGridFull>
          <InlineField
            label="Motorkod"
            undoable
            validate={validateText}
            value={vehicle.engineCode ?? ''}
            onSave={(value) => save({ engineCode: orNull(value) })}
          />
          <InlineField
            label="Bränsle"
            undoable
            validate={validateText}
            value={vehicle.fuelType ?? ''}
            onSave={(value) => save({ fuelType: orNull(value) })}
          />
          <InlineField
            label="Första registrering"
            type="date"
            value={vehicle.firstRegistrationDate ?? ''}
            onSave={(value) => save({ firstRegistrationDate: orNull(value) })}
          />
          <InlineField
            label="Senast besiktigad"
            type="date"
            value={vehicle.lastInspectionDate ?? ''}
            onSave={(value) => save({ lastInspectionDate: orNull(value) })}
          />
          <InlineField
            label="Nästa besiktning senast"
            type="date"
            value={vehicle.nextInspectionDueDate ?? ''}
            onSave={(value) => save({ nextInspectionDueDate: orNull(value) })}
          />
        </FieldGrid>
      </CardContent>
    </Card>
  );
}
