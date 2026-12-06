import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function ServiceNotFound() {
  return (
    <main id="main-content" className="result-page">
      <div className="site-container result-wrap">
        <p className="eyebrow">404</p>
        <h1 className="page-title mt-4">Den tjänsten finns inte.</h1>
        <p className="mt-6 max-w-xl text-lg text-white/80">
          Den kan ha bytt namn. På tjänstesidan hittar du allt vi erbjuder just
          nu.
        </p>
        <Link href="/tjanster" className="site-button site-button-primary mt-8">
          <ArrowLeft aria-hidden="true" className="size-4" /> Se alla tjänster
        </Link>
      </div>
    </main>
  );
}
