import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Phone } from 'lucide-react';
import { getTelephoneHref } from '@/lib/public/workshop';
import { getWorkshopInfo } from '@/lib/public/workshop-info';
import { BOOKING_CONFIRMATION } from '@/lib/public/booking-copy';

export const metadata: Metadata = {
  title: 'Tack för din förfrågan',
  description:
    'Vi har tagit emot din bokningsförfrågan och återkommer för att bekräfta tiden.',
  robots: { index: false, follow: true },
};

export default async function BookingThanksPage() {
  const info = await getWorkshopInfo();
  const telephoneHref = getTelephoneHref(info.workshop.phone);

  return (
    <main id="main-content" className="result-page">
      <div className="site-container result-wrap">
        <div className="max-w-3xl">
          <p className="eyebrow">Förfrågan mottagen</p>
          <h1 className="page-title">
            Tack. <em>Vi ringer tillbaka.</em>
          </h1>
          <p className="mt-5 max-w-2xl text-xl leading-relaxed text-concrete/70">
            {BOOKING_CONFIRMATION} Vi går igenom din förfrågan och återkommer
            normalt samma arbetsdag.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={telephoneHref} className="site-button site-button-hivis">
              <Phone aria-hidden="true" className="size-4" /> Ring{' '}
              {info.workshop.phone}
            </a>
            <Link
              href="/tjanster"
              className="site-button border border-white/30 text-white hover:bg-white/10"
            >
              Läs om våra tjänster
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
