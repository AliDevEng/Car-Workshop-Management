'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlusIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  USER_ROLE_LABELS,
  USER_ROLES,
  createUserInputSchema,
  type CreateUserInput,
} from 'shared';
import { FormField } from '@/components/form/form-field';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateUser } from '@/lib/api/users';

const DEFAULT_VALUES: CreateUserInput = {
  name: '',
  email: '',
  role: 'ADMIN',
  password: '',
};

const PASSWORD_MISMATCH = 'Lösenorden stämmer inte överens.';

/**
 * F11.2.2 — "Nytt konto". The admin chooses the password and hands it over in
 * person; v1 has no invitation emails.
 *
 * The repeated password is form state only and never reaches the API, so it
 * lives beside the form rather than in the shared request schema.
 */
export function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  const [repeated, setRepeated] = useState('');
  const [repeatedError, setRepeatedError] = useState<string | null>(null);
  const repeatedId = useId();
  const createUser = useCreateUser();
  const form = useForm<CreateUserInput>({
    resolver: zodResolver(createUserInputSchema),
    defaultValues: DEFAULT_VALUES,
  });

  function reset(): void {
    form.reset(DEFAULT_VALUES);
    setRepeated('');
    setRepeatedError(null);
  }

  async function submit(input: CreateUserInput): Promise<void> {
    if (input.password !== repeated) {
      setRepeatedError(PASSWORD_MISMATCH);
      return;
    }
    try {
      // Sign-in matches the stored address exactly, so it is stored the way
      // a login form will most likely send it.
      const created = await createUser.mutateAsync({
        ...input,
        email: input.email.toLowerCase(),
      });
      notifySuccess(
        `Kontot för ${created.name} har skapats.`,
        `${created.email} kan logga in nu.`,
      );
      setOpen(false);
      reset();
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button">
          <PlusIcon aria-hidden="true" />
          Nytt konto
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nytt konto</DialogTitle>
          <DialogDescription>
            Personen loggar in med e-postadressen och lösenordet du anger här.
            Lämna över lösenordet personligen, inte via e-post eller sms.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={(event) => {
            void form.handleSubmit(submit)(event);
          }}
        >
          <DialogBody>
            <FormField control={form.control} name="name" label="Namn" required>
              {({ field, aria }) => (
                <Input {...aria} {...field} autoComplete="off" />
              )}
            </FormField>

            <FormField
              control={form.control}
              name="email"
              label="E-post"
              required
            >
              {({ field, aria }) => (
                <Input {...aria} {...field} type="email" autoComplete="off" />
              )}
            </FormField>

            <FormField
              control={form.control}
              name="role"
              label="Roll"
              required
              description="En administratör kan även hantera konton och inställningar."
            >
              {({ field, aria }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id={aria.id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {USER_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {USER_ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>

            <FormField
              control={form.control}
              name="password"
              label="Lösenord"
              required
              description="Minst 12 tecken."
            >
              {({ field, aria }) => (
                // `new-password` keeps the browser from filling in the signed-in
                // admin's own password, and lets a password manager suggest one.
                <Input
                  {...aria}
                  {...field}
                  type="password"
                  autoComplete="new-password"
                />
              )}
            </FormField>

            <Field data-invalid={repeatedError === null ? undefined : 'true'}>
              <FieldLabel htmlFor={repeatedId} className="text-sm font-medium">
                Upprepa lösenordet
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
                <span className="sr-only">(obligatoriskt)</span>
              </FieldLabel>
              <Input
                id={repeatedId}
                type="password"
                autoComplete="new-password"
                aria-required
                aria-invalid={repeatedError === null ? undefined : true}
                aria-describedby={
                  repeatedError === null ? undefined : `${repeatedId}-error`
                }
                value={repeated}
                onChange={(event) => {
                  setRepeated(event.target.value);
                  setRepeatedError(null);
                }}
              />
              {repeatedError === null ? null : (
                <FieldError id={`${repeatedId}-error`}>
                  {repeatedError}
                </FieldError>
              )}
            </Field>
          </DialogBody>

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
            <Button type="submit" isPending={form.formState.isSubmitting}>
              Skapa konto
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
