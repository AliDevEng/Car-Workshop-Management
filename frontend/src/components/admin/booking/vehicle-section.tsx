'use client';

import { CarFrontIcon, SearchIcon, XIcon } from 'lucide-react';
import {
  PickedRecord,
  VehicleSearch,
  type PickedVehicle,
} from '@/components/admin/booking/record-search';
import { TextField } from '@/components/admin/booking/text-field';
import {
  EMPTY_VEHICLE_MODEL_PICKER,
  VehicleModelPicker,
  type VehicleModelPickerValue,
} from '@/components/admin/vehicle-model-picker';
import { RegNrInput } from '@/components/form/reg-nr-input';
import { Button } from '@/components/ui/button';
import type { BookingProblems } from '@/lib/admin/booking-form';

export interface VehicleDraft {
  /** `NONE` until somebody asks for a vehicle: it is optional (§6.2). */
  readonly mode: 'NONE' | 'NEW' | 'EXISTING';
  readonly registrationNumber: string;
  readonly makeModel: VehicleModelPickerValue;
  readonly modelYear: string;
  readonly picked: PickedVehicle | null;
}

export const EMPTY_VEHICLE: VehicleDraft = {
  mode: 'NONE',
  registrationNumber: '',
  makeModel: EMPTY_VEHICLE_MODEL_PICKER,
  modelYear: '',
  picked: null,
};

/** The booking does not move a car from one owner to another (§6.3). */
export function otherOwnerNote(
  vehicle: Pick<PickedVehicle, 'customerId'>,
  customerId: string | null,
): string | null {
  return vehicle.customerId === null || vehicle.customerId === customerId
    ? null
    : 'Fordonet står på en annan kund i registret. Bokningen ändrar inte ägaren.';
}

export function VehicleSection({
  idPrefix,
  draft,
  onChange,
  problems,
  customerId,
}: {
  readonly idPrefix: string;
  readonly draft: VehicleDraft;
  readonly onChange: (draft: VehicleDraft) => void;
  readonly problems: BookingProblems;
  /** The chosen customer, whose own cars are offered first. */
  readonly customerId: string | null;
}) {
  if (draft.mode === 'NONE') {
    return (
      <Button
        size="lg"
        type="button"
        variant="secondary"
        className="self-start"
        onClick={() => {
          onChange({
            ...draft,
            mode: customerId === null ? 'NEW' : 'EXISTING',
          });
        }}
      >
        <CarFrontIcon aria-hidden="true" />
        Lägg till fordon
      </Button>
    );
  }

  const isNew = draft.mode === 'NEW';
  const ownerNote =
    draft.picked === null ? null : otherOwnerNote(draft.picked, customerId);
  const regNrProblemId = `${idPrefix}-regnr-problem`;

  return (
    <section
      aria-labelledby={`${idPrefix}-vehicle-heading`}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={`${idPrefix}-vehicle-heading`}
          className="font-heading text-base font-medium"
        >
          Fordon
        </h3>
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => {
              onChange({ ...draft, mode: isNew ? 'EXISTING' : 'NEW' });
            }}
          >
            {isNew ? (
              <SearchIcon aria-hidden="true" />
            ) : (
              <CarFrontIcon aria-hidden="true" />
            )}
            {isNew ? 'Sök befintligt fordon' : 'Skriv in ett nytt fordon'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => {
              onChange({ ...draft, mode: 'NONE' });
            }}
          >
            <XIcon aria-hidden="true" />
            Ta bort fordonet
          </Button>
        </div>
      </div>

      {isNew ? (
        <>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${idPrefix}-regnr`}
              className="text-sm font-medium"
            >
              Registreringsnummer
            </label>
            <RegNrInput
              id={`${idPrefix}-regnr`}
              value={draft.registrationNumber}
              aria-invalid={problems.regnr === undefined ? undefined : true}
              aria-describedby={
                problems.regnr === undefined ? undefined : regNrProblemId
              }
              onChange={(registrationNumber) => {
                onChange({ ...draft, registrationNumber });
              }}
            />
            {problems.regnr === undefined ? null : (
              <p
                id={regNrProblemId}
                role="alert"
                className="text-sm text-destructive"
              >
                {problems.regnr}
              </p>
            )}
          </div>
          <VehicleModelPicker
            idPrefix={idPrefix}
            value={draft.makeModel}
            onChange={(makeModel) => {
              onChange({ ...draft, makeModel });
            }}
          />
          <TextField
            id={`${idPrefix}-model-year`}
            label="Årsmodell"
            isOptional
            inputMode="numeric"
            placeholder="2014"
            className="sm:w-40"
            value={draft.modelYear}
            problem={problems['model-year']}
            onValueChange={(modelYear) => {
              onChange({ ...draft, modelYear });
            }}
          />
        </>
      ) : draft.picked === null ? (
        <VehicleSearch
          id={`${idPrefix}-vehicle`}
          problem={problems.vehicle ?? null}
          customerId={customerId}
          onPick={(picked) => {
            onChange({ ...draft, picked });
          }}
        />
      ) : (
        <>
          <PickedRecord
            title={draft.picked.registrationNumberDisplay}
            detail={`${draft.picked.make} ${draft.picked.model}`}
            action={
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={() => {
                  onChange({ ...draft, picked: null });
                }}
              >
                Byt fordon
              </Button>
            }
          />
          {ownerNote === null ? null : (
            <p className="text-sm text-muted-foreground">{ownerNote}</p>
          )}
        </>
      )}
    </section>
  );
}
