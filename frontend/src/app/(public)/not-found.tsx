import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <main id="main-content" className="result-page">
      <div className="site-container result-wrap">
        <p className="eyebrow">404 · FEL VÄG</p>
        <h1 className="page-title mt-4">Här tog vägen slut.</h1>
        <p className="mt-6 max-w-xl text-lg text-white/80">
          Sidan finns inte längre, men verkstaden är precis där den ska vara.
        </p>
        <Link href="/" className="site-button site-button-primary mt-8">
          <ArrowLeft aria-hidden="true" className="size-4" /> Till startsidan
        </Link>
      </div>
    </main>
  );
}
