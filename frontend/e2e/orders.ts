import { expect, type Page } from '@playwright/test';
import {
  apiErrorSchema,
  customerSchema,
  vehicleSchema,
  workOrderResponseSchema,
  type CreateWorkOrderInput,
  type WorkOrderDetail,
  type WorkOrderStatus,
} from 'shared';
import { csrfHeaders } from './accounts';

/** Records made through the API, for tests that are about something else. */

export async function post(
  page: Page,
  path: string,
  data: unknown,
): Promise<unknown> {
  const response = await page.request.post(`/api${path}`, {
    headers: await csrfHeaders(page),
    data,
  });
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json();
}

const LETTERS = 'ABCDEFGHJKLMNOPRSTUWXYZ';
export function uniquePlate(): string {
  const letter = () => LETTERS[Math.floor(Math.random() * LETTERS.length)];
  const digits = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return `${letter() ?? 'A'}${letter() ?? 'A'}${letter() ?? 'A'}${digits}`;
}

export async function createCustomer(page: Page, name: string) {
  return customerSchema.parse(
    await post(page, '/customers', {
      type: 'PRIVATE',
      name: `${name} ${uniquePlate()}`,
      phone: '070-555 44 33',
    }),
  );
}

export async function createVehicle(page: Page, customerId?: string) {
  return vehicleSchema.parse(
    await post(page, '/vehicles', {
      registrationNumber: uniquePlate(),
      make: 'Testmärke',
      model: 'Testmodell',
      ...(customerId === undefined ? {} : { customerId }),
    }),
  );
}

export async function createOrder(
  page: Page,
  input: CreateWorkOrderInput,
): Promise<WorkOrderDetail> {
  return workOrderResponseSchema.parse(await post(page, '/work-orders', input))
    .workOrder;
}

/** A draft for a customer and a car of its own. */
export async function createDraftOrder(
  page: Page,
  description: string,
  assignedUserId?: string,
) {
  const customer = await createCustomer(page, 'E2E Kund');
  const vehicle = await createVehicle(page, customer.id);
  const workOrder = await createOrder(page, {
    customerId: customer.id,
    vehicleId: vehicle.id,
    description,
    ...(assignedUserId === undefined ? {} : { assignedUserId }),
  });
  return { workOrder, customer, vehicle };
}

export async function changeStatus(
  page: Page,
  { id, version }: Pick<WorkOrderDetail, 'id' | 'version'>,
  status: WorkOrderStatus,
): Promise<WorkOrderDetail> {
  const { workOrder } = workOrderResponseSchema.parse(
    await post(page, `/work-orders/${id}/status`, { status, version }),
  );
  return workOrder;
}

/** An order that has started, and so has a number. */
export async function createStartedOrder(
  page: Page,
  description: string,
  assignedUserId?: string,
) {
  const created = await createDraftOrder(page, description, assignedUserId);
  const workOrder = await changeStatus(page, created.workOrder, 'IN_PROGRESS');
  return { ...created, workOrder };
}

/** An hour's work at 800 kr excluding VAT. */
export async function addLine(
  page: Page,
  orderId: string,
  description: string,
) {
  const { workOrder } = workOrderResponseSchema.parse(
    await post(page, `/work-orders/${orderId}/lines`, {
      type: 'LABOUR',
      description,
      quantity: '1',
      unit: 'HOUR',
      unitPriceOre: 80_000,
      vatRateBps: 2500,
    }),
  );
  return workOrder;
}

/** Refuses writes whose address matches until the returned function is called. */
export async function breakWrites(page: Page, address: RegExp) {
  await page.route(address, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 503,
          json: apiErrorSchema.parse({
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Servern är nere.',
              requestId: 'e2e',
            },
          }),
        })
      : route.fallback(),
  );
  return () => page.unroute(address);
}
