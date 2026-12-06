import type { Metadata } from 'next';
import { Phone } from 'lucide-react';
import { normaliseRegNr } from 'shared';
import { BookingForm } from '@/components/public/booking-form';
import { services } from '@/lib/public/services';
import { getTelephoneHref, getWorkshopInfo } from '@/lib/public/workshop';
import { BOOKING_EXPLANATION } from '@/lib/public/booking-copy';

export const metadata: Metadata = {
  title: 'Bokningsförfrågan',
  description: 'Skicka en bokningsförfrågan till M&R AUTOMOTIVE.',
  robots: { index: false, follow: true },
};

type BookingPageProps = {
  readonly searchParams: Promise<{ regnr?: string; tjanst?: string }>;
};

export default async function BookingPage({ searchParams }: BookingPageProps) {
  const [params, info] = await Promise.all([searchParams, getWorkshopInfo()]);
  const registrationNumber = normaliseRegNr(params.regnr ?? '');
  const selectedServiceSlug = services.some(
    (service) => service.slug === params.tjanst,
  )
    ? params.tjanst
    : undefined;
  const telephoneHref = getTelephoneHref(info.workshop.phone);

  return (
    <main id="main-content" className="booking-page">
      <div className="site-container booking-page-grid">
        <header className="booking-page-intro">
          <p className="eyebrow">Bokningsförfrågan</p>
          <h1 className="page-title">
            Berätta vad <em>bilen behöver.</em>
          </h1>
          <p>{BOOKING_EXPLANATION}</p>
          <a href={telephoneHref} className="text-action">
            <Phone aria-hidden="true" /> Ring {info.workshop.phone}
          </a>
        </header>
        <section className="booking-sheet" aria-label="Bokningsformulär">
          <BookingForm
            defaultRegistrationNumber={registrationNumber}
            selectedServiceSlug={selectedServiceSlug}
            services={services}
            workshopPhone={info.workshop.phone}
            telephoneHref={telephoneHref}
          />
        </section>
      </div>
    </main>
  );
}
