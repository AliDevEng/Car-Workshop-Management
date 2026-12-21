'use client';

import { PlusIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { stockholmDate } from 'shared';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { DatePicker } from '@/components/form/date-picker';
import { OdometerInput } from '@/components/form/odometer-input';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { useCreateWorkReceipt } from '@/lib/api/work-receipts';

/**
 * F14.2.1/F14.2.2 — "Skapa arbetskvitto" from a completed work order,
 * snapshotting its priced lines (§6.7a).
 *
 * Two fields, and both are here rather than on the draft's own page because
 * both are decisions about the job rather than about the document:
 *
 * - **the odometer reading is required** (§6.7a as amended 2026-12-21): the
 *   receipt doubles as the service record the next workshop reads the mileage
 *   off, so a receipt without one is a receipt that has to be re-issued;
 * - **the date is chosen** — it defaults to today but a job finished on Friday
 *   and written up on Monday has to say Friday. Future dates are not offered,
 *   and the backend refuses one by field regardless.
 *
 * Everything else the receipt carries — *övrig info*, the next service — is
 * editable on the draft, where the lines and totals are visible beside it.
 */
export function CreateWorkReceiptDialog({
  workOrderId,
  odometerKmOut,
  disabled = false,
}: {
  readonly workOrderId: string;
  /**
   * The reading taken when the order was completed (§6.4), offered as the
   * starting value. It is the same measurement the receipt wants, taken on the
   * same car on the same visit — retyping it is how the two come to disagree.
   * Still editable: a receipt written days later may have a newer reading.
   */
  readonly odometerKmOut: number | null;
  readonly disabled?: boolean;
}) {
  const router = useRouter();
  const createWorkReceipt = useCreateWorkReceipt(workOrderId);
  const [open, setOpen] = useState(false);
  const [performedOn, setPerformedOn] = useState(() =>
    stockholmDate(new Date()),
  );
  const [odometerKm, setOdometerKm] = useState<number | null>(odometerKmOut);

  function reset(): void {
    setPerformedOn(stockholmDate(new Date()));
    setOdometerKm(odometerKmOut);
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (odometerKm === null) {
      return;
    }

    try {
      const response = await createWorkReceipt.mutateAsync({
        odometerKm,
        performedOn,
      });
      notifySuccess('Arbetskvittot är skapat som utkast.');
      setOpen(false);
      reset();
      router.push(
        `/admin/arbetsordrar/${workOrderId}/arbetskvitton/${response.workReceipt.id}`,
      );
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" size="sm" disabled={disabled}>
          <PlusIcon aria-hidden="true" />
          Skapa arbetskvitto
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Skapa arbetskvitto</DialogTitle>
          <DialogDescription>
            Arbetskvittot tar en ögonblicksbild av arbetsorderns rader med
            priser. Utkastet kan justeras innan det slutförs.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => void submit(event)}
        >
          <Field>
            <FieldLabel htmlFor="work-receipt-performed-on">
              Utfört datum
            </FieldLabel>
            <FieldDescription>
              Dagen arbetet utfördes, inte dagen kvittot skrivs.
            </FieldDescription>
            <DatePicker
              id="work-receipt-performed-on"
              value={performedOn}
              onChange={(value) => {
                if (value !== null) {
                  setPerformedOn(value);
                }
              }}
              disableFuture
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="work-receipt-odometer">
              Mätarställning
            </FieldLabel>
            <OdometerInput
              id="work-receipt-odometer"
              value={odometerKm}
              onChange={setOdometerKm}
            />
          </Field>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false);
              }}
            >
              Avbryt
            </Button>
            <Button
              type="submit"
              disabled={odometerKm === null}
              isPending={createWorkReceipt.isPending}
            >
              Skapa arbetskvitto
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
