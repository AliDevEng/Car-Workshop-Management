import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUserSchema } from 'shared';
import { LoginForm } from '@/components/admin/login-form';
import { BrandMark } from '@/components/public/brand-mark';
import { ApiError } from '@/lib/api';
import { apiFetchServer } from '@/lib/api/server';
import { sanitiseAdminReturnTo } from '@/lib/admin/return-to';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export const metadata: Metadata = {
  title: 'Logga in',
  robots: { index: false, follow: false },
};

async function hasActiveSession(): Promise<boolean> {
  try {
    await apiFetchServer('/auth/me', currentUserSchema);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'UNAUTHORIZED') {
      return false;
    }
    throw error;
  }
}

export default async function LoginPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Already signed in: skip the form. The session is verified against the API,
  // not just the cookie's presence, so a stale cookie still reaches the form.
  if (await hasActiveSession()) {
    const { returnTo } = await searchParams;
    redirect(
      sanitiseAdminReturnTo(typeof returnTo === 'string' ? returnTo : null),
    );
  }

  const { workshop } = await getWorkshopInfo();

  return (
    <main className="grid min-h-screen place-items-center px-4 py-8">
      <section className="w-full max-w-sm">
        <div className="mb-8">
          <BrandMark size="feature" surface="light" />
          <div>
            <h1 className="type-display text-2xl font-semibold">Logga in</h1>
            <p className="text-sm text-muted-foreground">{workshop.name}</p>
          </div>
        </div>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
