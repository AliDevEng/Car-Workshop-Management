import Link from 'next/link';
import { BrandMark } from '@/components/public/brand-mark';
import NotFoundPage from './(public)/not-found';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export default async function UnmatchedPage() {
  const { workshop } = await getWorkshopInfo();

  return (
    <div className="public-scope flex min-h-svh flex-col bg-steel [&>main]:flex-1">
      <header className="site-container py-2">
        <Link
          href="/"
          className="inline-flex"
          aria-label={`${workshop.name}, startsida`}
        >
          <BrandMark />
        </Link>
      </header>
      <NotFoundPage />
    </div>
  );
}
