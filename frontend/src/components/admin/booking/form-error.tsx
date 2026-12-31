import { ApiError } from '@/lib/api';

/**
 * Why a form could not be saved, inside the form. A toast on its own is easy to
 * miss, and says nothing about the input still being there.
 */
export function FormError({ error }: { readonly error: unknown }) {
  if (error === null || error === undefined) {
    return null;
  }
  const { message, requestId } =
    error instanceof ApiError
      ? error
      : { message: 'Något gick fel. Försök igen.', requestId: undefined };
  return (
    <div
      role="alert"
      className="w-full rounded-sharp border border-destructive/50 bg-destructive/10 p-3 text-sm"
    >
      <p className="font-medium text-destructive">{message}</p>
      <p className="text-muted-foreground">
        Inget är sparat. Det du har skrivit finns kvar.
        {requestId === undefined || requestId === 'n/a'
          ? ''
          : ` Referens: ${requestId}`}
      </p>
    </div>
  );
}
