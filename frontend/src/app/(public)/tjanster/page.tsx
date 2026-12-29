import type { Metadata } from 'next';
import { ArrowUpRight } from 'lucide-react';
import { BookingButton } from '@/components/public/booking-provider';
import { ServiceCard } from '@/components/public/service-card';
import { services } from '@/lib/public/services';
import { BOOKING_ACTION_LABEL } from '@/lib/public/booking-copy';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export async function generateMetadata(): Promise<Metadata> {
  const { workshop } = await getWorkshopInfo();
  return {
    title: 'Tjänster',
    description: `Bilservice, felsökning, bromsar, däck, AC och avancerade mekaniska reparationer i ${workshop.city}.`,
    alternates: { canonical: '/tjanster' },
  };
}

export default function ServicesPage() {
  return (
    <main id="main-content">
      <header className="site-container editorial-heading">
        <div>
          <p className="eyebrow">Tjänster</p>
          <h1 className="page-title">
            Allt bilen behöver. <em>Inget den inte behöver.</em>
          </h1>
        </div>
        <p className="page-lead">
          Från oljebyte till avancerad felsökning. Se vad som ingår, hur lång
          tid det brukar ta och våra vägledande priser.
        </p>
      </header>
      <section
        aria-label="Alla verkstadstjänster"
        className="site-container catalogue catalogue-list"
      >
        <div className="service-grid">
          {services.map((service) => (
            <ServiceCard key={service.slug} service={service} />
          ))}
        </div>
      </section>
      <section className="booking-band">
        <div className="site-container">
          <div>
            <h2>Osäker på vad bilen behöver?</h2>
            <p>
              Beskriv vad du ser, hör eller känner så hjälper vi dig vidare.
            </p>
          </div>
          <BookingButton
            selectedServiceSlug="felsokning"
            className="site-button site-button-dark"
          >
            {BOOKING_ACTION_LABEL}
            <ArrowUpRight aria-hidden="true" />
          </BookingButton>
        </div>
      </section>
    </main>
  );
}
