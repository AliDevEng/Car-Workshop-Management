'use client';

import {
  CUSTOMER_TYPE_LABELS,
  CUSTOMER_TYPES,
  customerTypeSchema,
  emailSchema,
  nameSchema,
  orgNumberSchema,
  phoneInputSchema,
  shortTextSchema,
  type CustomerDetail,
  type UpdateCustomerInput,
} from 'shared';
import { FieldGrid, FieldGridFull } from '@/components/admin/field-grid';
import { InlineField } from '@/components/admin/inline-field';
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
import { orNull, schemaValidator } from '@/lib/admin/validators';

const validateName = schemaValidator(nameSchema);
const validatePhone = schemaValidator(phoneInputSchema);
const validateEmail = schemaValidator(emailSchema);
const validateOrgNumber = schemaValidator(orgNumberSchema);
const validateAddress = schemaValidator(shortTextSchema);

/** Rejects when nothing was saved. The field then keeps what was typed. */
export type SaveCustomer = (patch: UpdateCustomerInput) => Promise<void>;

function CustomerTypeField({
  type,
  save,
}: {
  readonly type: CustomerDetail['type'];
  readonly save: SaveCustomer;
}) {
  const field = useAutosaveField({
    label: 'Typ',
    value: type,
    save: (next) => save({ type: next }),
  });
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor="customer-type" className="text-sm font-medium">
        Typ
      </label>
      <Select
        value={field.draft}
        onValueChange={(next) => {
          field.edit(customerTypeSchema.parse(next));
          void field.commit();
        }}
      >
        <SelectTrigger
          id="customer-type"
          className="w-full"
          aria-invalid={field.phase === 'failed'}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CUSTOMER_TYPES.map((option) => (
            <SelectItem key={option} value={option}>
              {CUSTOMER_TYPE_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError>{field.error}</FieldError>
    </div>
  );
}

/** Everything about the customer that can be edited. Each field saves itself. */
export function CustomerContactForm({
  customer,
  save,
}: {
  readonly customer: CustomerDetail;
  readonly save: SaveCustomer;
}) {
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Kontaktuppgifter</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGrid>
          <CustomerTypeField type={customer.type} save={save} />
          {customer.type === 'COMPANY' ? (
            <InlineField
              label="Organisationsnummer"
              undoable
              value={customer.orgNumber ?? ''}
              validate={validateOrgNumber}
              onSave={(value) => save({ orgNumber: orNull(value) })}
            />
          ) : null}
          <FieldGridFull>
            <InlineField
              label="Namn"
              value={customer.name}
              required
              undoable
              validate={validateName}
              onSave={(name) => save({ name })}
            />
          </FieldGridFull>
          <InlineField
            label="Telefon"
            type="tel"
            value={customer.phone}
            required
            undoable
            validate={validatePhone}
            onSave={(phone) => save({ phone })}
          />
          <InlineField
            label="E-post"
            type="email"
            undoable
            value={customer.email ?? ''}
            validate={validateEmail}
            onSave={(value) => save({ email: orNull(value) })}
          />
          <FieldGridFull>
            <InlineField
              label="Adress"
              undoable
              value={customer.address ?? ''}
              validate={validateAddress}
              onSave={(value) => save({ address: orNull(value) })}
            />
          </FieldGridFull>
        </FieldGrid>
      </CardContent>
    </Card>
  );
}
