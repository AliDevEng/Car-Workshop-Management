import { ErrorState } from '@/components/admin/states';
import { ApiError } from '@/lib/api';

/** The error state for whatever a query failed with. */
export function QueryError({
  error,
  fallback,
  onRetry,
  className,
}: {
  readonly error: Error;
  /** Said when the failure carries no message meant for a user. */
  readonly fallback: string;
  readonly onRetry: () => void;
  readonly className?: string;
}) {
  const { message, requestId } =
    error instanceof ApiError ? error : ApiError.invalidResponse(fallback);
  return (
    <ErrorState
      message={message}
      onRetry={onRetry}
      {...(requestId === undefined ? {} : { requestId })}
      {...(className === undefined ? {} : { className })}
    />
  );
}
