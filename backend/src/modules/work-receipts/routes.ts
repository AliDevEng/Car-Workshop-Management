import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  IDEMPOTENCY_KEY_HEADER,
  apiErrorSchema,
  createWorkReceiptInputSchema,
  cursorQuerySchema,
  idempotencyKeySchema,
  updateWorkReceiptInputSchema,
  workOrderIdParamsSchema,
  workReceiptDetailSchema,
  workReceiptIdParamsSchema,
  workReceiptListQuerySchema,
  workReceiptListResponseSchema,
  workReceiptResponseSchema,
  type WorkReceiptResponse,
} from 'shared';
import { runIdempotent } from '../../lib/idempotency.js';
import { currentUser } from '../../plugins/auth.js';
import { clientIpHash } from '../auth/service.js';
import {
  correctWorkReceipt,
  createWorkReceipt,
  finaliseWorkReceiptInTransaction,
  getWorkOrderWorkReceipts,
  getWorkReceipt,
  getWorkReceipts,
  loadWorkshopDetails,
  updateWorkReceipt,
} from './service.js';

/**
 * Arbetskvitton (PROJECT_SPEC.md §6.7a; B15.6).
 *
 * Every route is `authenticated` rather than `ADMIN`, and §6.7a says so
 * explicitly: "Both administrators and mechanics may create one." The same
 * reasoning §5.3 applies to quoting applies here — a mechanic who cannot hand
 * a customer their receipt without fetching an owner writes one by hand
 * instead.
 *
 * The two work-order-scoped routes live here rather than in the work-order
 * module, because they answer with receipt contracts — the choice B7 made for
 * the identical pair on quotes.
 */
const authenticated = { auth: 'authenticated' } as const;

/**
 * The `Idempotency-Key` header (§8.1), read as `unknown` and validated.
 *
 * A duplicated header arrives as an array, which would stringify to `a,b` and
 * become a key of its own. An unusable value is treated as *absent* rather
 * than rejected: the header is optional, and refusing the whole request over
 * it would turn a misconfigured proxy into an outage.
 */
function idempotencyKey(request: FastifyRequest): string | undefined {
  const raw: unknown = request.headers[IDEMPOTENCY_KEY_HEADER];
  const parsed = idempotencyKeySchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export function registerWorkReceiptRoutes(app: FastifyInstance): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/api/work-receipts',
    {
      config: authenticated,
      schema: {
        querystring: workReceiptListQuerySchema,
        response: { 200: workReceiptListResponseSchema },
      },
    },
    (request) =>
      getWorkReceipts(app.prisma, {
        limit: request.query.limit,
        cursor: request.query.cursor,
        status: request.query.status,
        workOrderId: request.query.workOrderId,
      }),
  );

  routes.get(
    '/api/work-receipts/:id',
    {
      config: authenticated,
      schema: {
        params: workReceiptIdParamsSchema,
        response: { 200: workReceiptDetailSchema, 404: apiErrorSchema },
      },
    },
    (request) => getWorkReceipt(app.prisma, request.params.id),
  );

  // --- Work-order-scoped -----------------------------------------------------

  routes.get(
    '/api/work-orders/:id/work-receipts',
    {
      config: authenticated,
      schema: {
        params: workOrderIdParamsSchema,
        querystring: cursorQuerySchema,
        response: { 200: workReceiptListResponseSchema, 404: apiErrorSchema },
      },
    },
    (request) =>
      getWorkOrderWorkReceipts(app.prisma, request.params.id, {
        limit: request.query.limit,
        cursor: request.query.cursor,
      }),
  );

  routes.post(
    '/api/work-orders/:id/work-receipts',
    {
      config: authenticated,
      schema: {
        params: workOrderIdParamsSchema,
        body: createWorkReceiptInputSchema,
        response: {
          201: workReceiptResponseSchema,
          400: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = await createWorkReceipt(
        app.prisma,
        currentUser(request).id,
        clientIpHash(app, request),
        request.params.id,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  // --- Draft edits -----------------------------------------------------------

  routes.patch(
    '/api/work-receipts/:id',
    {
      config: authenticated,
      schema: {
        params: workReceiptIdParamsSchema,
        body: updateWorkReceiptInputSchema,
        response: {
          200: workReceiptResponseSchema,
          400: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    (request) =>
      updateWorkReceipt(
        app.prisma,
        currentUser(request).id,
        clientIpHash(app, request),
        request.params.id,
        request.body,
      ),
  );

  /**
   * Finalising renders the PDF, writes the `Document`, spends the §4.4 number
   * and freezes the receipt — the one mutation in this module that creates a
   * money-affecting record, so §8.1 gives it the `Idempotency-Key` header.
   *
   * The wrapper owns the transaction, so the document row, the number and the
   * stored replay commit together. Without the key a double-tapped *Slutför*
   * gets a `409`, which is correct but tells the user their own retry failed;
   * with it, they get the answer they already earned.
   */
  routes.post(
    '/api/work-receipts/:id/finalise',
    {
      config: authenticated,
      schema: {
        params: workReceiptIdParamsSchema,
        response: {
          200: workReceiptResponseSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const actorId = currentUser(request).id;
      const ipHash = clientIpHash(app, request);
      const { id } = request.params;

      // Read before the transaction opens: workshop details are configuration
      // rather than part of the atomic unit, and finalising already holds its
      // connection for the length of a render.
      const workshop = await loadWorkshopDetails(app.prisma);

      return runIdempotent<WorkReceiptResponse>(
        app.prisma,
        {
          key: idempotencyKey(request),
          userId: actorId,
          endpoint: `POST /api/work-receipts/${id}/finalise`,
          request: { id },
          statusCode: 200,
          responseSchema: workReceiptResponseSchema,
          // The render happens inside this transaction — see
          // `finaliseWorkReceiptInTransaction` for why it has to. §8.3 caps a
          // render at 10 seconds and serialises renders, so the ceiling has to
          // clear that plus the queue wait, or a healthy finalisation aborts
          // with `P2028` under exactly the load the queue exists to handle.
          transaction: { maxWait: 15_000, timeout: 30_000 },
        },
        (tx) =>
          finaliseWorkReceiptInTransaction(tx, actorId, ipHash, id, {
            storageRoot: app.env.STORAGE_PATH,
            workshop,
          }),
      );
    },
  );

  /**
   * A correction of a finalised receipt. A `POST` to a sub-resource rather
   * than a `PATCH`, because it does not change this receipt — it creates
   * another one, and answering `201` with the new receipt's id is what tells
   * the client which record it is now looking at.
   */
  routes.post(
    '/api/work-receipts/:id/correct',
    {
      config: authenticated,
      schema: {
        params: workReceiptIdParamsSchema,
        body: createWorkReceiptInputSchema,
        response: {
          201: workReceiptResponseSchema,
          400: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const corrected = await correctWorkReceipt(
        app.prisma,
        currentUser(request).id,
        clientIpHash(app, request),
        request.params.id,
        request.body,
      );
      return reply.status(201).send(corrected);
    },
  );
}
