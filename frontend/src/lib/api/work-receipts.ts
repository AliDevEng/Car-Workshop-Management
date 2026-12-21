import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  IDEMPOTENCY_KEY_HEADER,
  workReceiptDetailSchema,
  workReceiptListResponseSchema,
  workReceiptResponseSchema,
  type CreateWorkReceiptInput,
  type UpdateWorkReceiptInput,
  type WorkReceiptResponse,
} from 'shared';
import { apiFetch } from './client';
import { queryKeys } from './keys';

/**
 * Arbetskvitton (F14.4.1; `PROJECT_SPEC.md` §6.7a, backend B15).
 *
 * One hook per route, shaped exactly like `quotes.ts` — the two documents make
 * the same promises (snapshot on create, finalise freezes, a correction is a
 * new revision), so a screen that knows one knows the other.
 *
 * Only `limit`, as in `quotes.ts`: these hooks are always scoped to one work
 * order. A top-level receipt list with status filters is a different screen
 * nothing in F14 asks for, and the parameters for it would be dead surface.
 */
export interface WorkOrderWorkReceiptListParams {
  readonly limit?: number;
}

function listPath(
  base: string,
  params: WorkOrderWorkReceiptListParams,
): string {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  const query = search.toString();
  return query === '' ? base : `${base}?${query}`;
}

/** F14.2.1 — every revision of a work order's receipt, newest first. */
export function useWorkOrderWorkReceipts(
  workOrderId: string,
  params: WorkOrderWorkReceiptListParams = {},
  options: { readonly enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.workOrderWorkReceipts(workOrderId, params),
    queryFn: () =>
      apiFetch(
        listPath(`/work-orders/${workOrderId}/work-receipts`, params),
        workReceiptListResponseSchema,
      ),
    enabled: (options.enabled ?? true) && workOrderId !== '',
  });
}

export function useWorkReceipt(id: string | null) {
  return useQuery({
    queryKey: queryKeys.workReceipt(id ?? ''),
    queryFn: () =>
      apiFetch(`/work-receipts/${id ?? ''}`, workReceiptDetailSchema),
    enabled: id !== null,
  });
}

/**
 * Every mutation answers with the freshly loaded detail, written straight into
 * the cache so a screen that just finalised does not need a second round trip —
 * `applyQuoteResponse`'s pattern.
 *
 * The work order itself is invalidated too (F14.4.2): finalising writes a
 * `Document`, and the order's page is where that document is listed. Nothing
 * else is declared, because nothing else changes — a receipt records work that
 * was already completed, and completion is where the stock moved.
 */
function applyWorkReceiptResponse(
  queryClient: QueryClient,
  response: WorkReceiptResponse,
): typeof response.workReceipt {
  const { workReceipt } = response;
  queryClient.setQueryData(queryKeys.workReceipt(workReceipt.id), workReceipt);
  void queryClient.invalidateQueries({
    queryKey: queryKeys.workOrderWorkReceipts(workReceipt.workOrderId, {}),
  });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.workOrder(workReceipt.workOrderId),
  });
  return workReceipt;
}

export function useCreateWorkReceipt(workOrderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWorkReceiptInput) =>
      apiFetch(
        `/work-orders/${workOrderId}/work-receipts`,
        workReceiptResponseSchema,
        { method: 'POST', body: input },
      ),
    onSuccess: (response) => {
      applyWorkReceiptResponse(queryClient, response);
    },
  });
}

export function useUpdateWorkReceipt(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateWorkReceiptInput) =>
      apiFetch(`/work-receipts/${id}`, workReceiptResponseSchema, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: (response) => {
      applyWorkReceiptResponse(queryClient, response);
    },
  });
}

/**
 * F14.3.1/F14.3.2 — finalising renders the PDF, spends the §4.4 `AK-` number
 * and freezes the receipt, so it carries an `Idempotency-Key` exactly as
 * sending a quote does (§8.1): a lost response and a retried tap must replay
 * rather than spend a second number.
 */
export function useFinaliseWorkReceipt(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (idempotencyKey: string) =>
      apiFetch(`/work-receipts/${id}/finalise`, workReceiptResponseSchema, {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
      }),
    onSuccess: (response) => {
      applyWorkReceiptResponse(queryClient, response);
    },
  });
}

/**
 * F14.3.4 — a correction: the next revision, snapshotting the order's lines as
 * they are now. Never an edit of the copy the customer is holding (§6.7a).
 */
export function useCorrectWorkReceipt(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWorkReceiptInput) =>
      apiFetch(`/work-receipts/${id}/correct`, workReceiptResponseSchema, {
        method: 'POST',
        body: input,
      }),
    onSuccess: (response) => {
      applyWorkReceiptResponse(queryClient, response);
    },
  });
}
