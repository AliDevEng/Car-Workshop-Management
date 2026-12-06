import Link from 'next/link';
import { BrandMark } from '@/components/public/brand-mark';
import NotFoundPage from './(public)/not-found';

export default function UnmatchedPage() {
  return (
    <div className="public-scope flex min-h-svh flex-col bg-steel [&>main]:flex-1">
      <header className="site-container py-2">
        <Link
          href="/"
          className="inline-flex"
          aria-label="M&R AUTOMOTIVE, startsida"
        >
          <BrandMark />
        </Link>
      </header>
      <NotFoundPage />
    </div>
  );
}
