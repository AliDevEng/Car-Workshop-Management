import type { Metadata } from 'next';
import {
  BOOKING_ACTION_LABEL,
  BOOKING_EXPLANATION,
} from '@/lib/public/booking-copy';
import Image from 'next/image';
import Link from 'next/link';
import { BookingButton } from '@/components/public/booking-provider';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  ReceiptText,
} from 'lucide-react';
import { notFound } from 'next/navigation';
import { getService, services } from '@/lib/public/services';
import { serialiseJsonLd } from '@/lib/public/workshop';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

type ServicePageProps = {
  readonly params: Promise<{ slug: string }>;
};

/**
 * Only the slugs below exist. Anything else is a 404 decided by the router
 * before streaming starts. With the public `loading.tsx` above, a
 * `notFound()` thrown inside the page would arrive after a 200 has already
 * been sent: a soft 404 that search engines index.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return services.map((service) => ({ slug: service.slug }));
}

export async function generateMetadata({
  params,
}: ServicePageProps): Promise<Metadata> {
  const { slug } = await params;
  const service = getService(slug);
  if (service === undefined) {
    return { title: 'Tjänsten hittades inte' };
  }
  const { workshop } = await getWorkshopInfo();
  return {
    title: service.name,
    description: service.shortDescription,
    alternates: { canonical: `/tjanster/${service.slug}` },
    openGraph: {
      title: `${service.name} | ${workshop.name}`,
      description: service.shortDescription,
      url: `/tjanster/${service.slug}`,
    },
  };
}

export default async function ServiceDetailPage({ params }: ServicePageProps) {
  const { slug } = await params;
  const service = getService(slug);
  if (service === undefined) {
    notFound();
  }

  const { workshop } = await getWorkshopInfo();
  const serviceJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: service.name,
    description: service.description,
    provider: {
      '@type': 'AutoRepair',
      name: workshop.name,
      url: 'https://mrautomotive.se',
    },
    areaServed: { '@type': 'City', name: workshop.city },
    offers: {
      '@type': 'Offer',
      description: service.fromPrice,
      priceCurrency: 'SEK',
    },
  };

  return (
    <main id="main-content">
      <article>
        <header className="service-cover">
          <div className="service-cover-image">
            <Image
              src={service.image.src}
              alt={service.image.alt}
              fill
              loading="eager"
              sizes="(max-width: 767px) 100vw, 52vw"
              className="object-cover"
            />
          </div>
          <div className="service-cover-copy">
            <Link href="/tjanster" className="text-action">
              <ArrowLeft aria-hidden="true" /> Alla tjänster
            </Link>
            <h1 className="page-title">{service.name}</h1>
            <p>{service.shortDescription}</p>
          </div>
        </header>
        <section className="site-container details-grid">
          <div>
            <p className="eyebrow">Om tjänsten</p>
            <h2 className="section-title">Det här ingår</h2>
            <p className="detail-description">{service.description}</p>
            <ul className="includes-list">
              {service.includes.map((item) => (
                <li key={item}>
                  <Check aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <aside className="estimate" aria-label="Pris och tidsåtgång">
            <div>
              <ReceiptText aria-hidden="true" />
              <p>
                Vägledande pris<strong>{service.fromPrice}</strong>
              </p>
            </div>
            <div>
              <Clock3 aria-hidden="true" />
              <p>
                Normal tidsåtgång<strong>{service.duration}</strong>
              </p>
            </div>
            <p>
              Slutpriset beror på bilmodell och vad kontrollen visar. Vi stämmer
              alltid av innan vi gör mer.
            </p>
            <BookingButton
              selectedServiceSlug={service.slug}
              className="site-button site-button-primary"
            >
              {BOOKING_ACTION_LABEL}
              <ArrowRight aria-hidden="true" />
            </BookingButton>
            <p>{BOOKING_EXPLANATION}</p>
          </aside>
        </section>
      </article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serialiseJsonLd(serviceJsonLd) }}
      />
    </main>
  );
}
