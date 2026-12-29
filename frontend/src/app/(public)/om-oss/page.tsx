import type { Metadata } from 'next';
import Image from 'next/image';
import { BookingButton } from '@/components/public/booking-provider';
import {
  BOOKING_ACTION_LABEL,
  BOOKING_EXPLANATION,
} from '@/lib/public/booking-copy';
import {
  ArrowRight,
  BadgeCheck,
  HeartHandshake,
  ScanSearch,
} from 'lucide-react';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export async function generateMetadata(): Promise<Metadata> {
  const { workshop } = await getWorkshopInfo();
  return {
    title: 'Om oss',
    description: `Lär känna den oberoende bilverkstaden i ${workshop.city} som kombinerar personligt ansvar med modern diagnostik.`,
    alternates: { canonical: '/om-oss' },
  };
}

const values = [
  {
    icon: ScanSearch,
    title: 'Nyfikenhet före gissning',
    text: 'Vi mäter, lyssnar och hittar orsaken innan vi föreslår en lösning.',
  },
  {
    icon: HeartHandshake,
    title: 'Ett handslag ska hålla',
    text: 'Priset du godkänner och arbetet vi lovar ska vara samma sak.',
  },
  {
    icon: BadgeCheck,
    title: 'Stolthet i detaljerna',
    text: 'Moment, vätskor och slutkontroll dokumenteras – även när ingen ser.',
  },
] as const;

export default async function AboutPage() {
  const { workshop } = await getWorkshopInfo();

  return (
    <main id="main-content">
      <header className="service-cover about-cover">
        <div className="service-cover-image">
          <Image
            src="/images/workshop-team.png"
            alt="Två mekaniker arbetar tillsammans vid en bil"
            fill
            loading="eager"
            sizes="(max-width: 767px) 100vw, 52vw"
            className="object-cover"
          />
        </div>
        <div className="service-cover-copy">
          <p className="eyebrow">Om oss</p>
          <h1 className="page-title">
            Ett löfte: <em>vi står för jobbet.</em>
          </h1>
          <p>
            {workshop.name} är liten med flit. Den som tar emot bilen förstår
            också vad som händer med den.
          </p>
        </div>
      </header>
      <section className="site-container catalogue">
        <div className="catalogue-heading">
          <div>
            <p className="eyebrow">Vår idé</p>
            <h2 className="section-title">
              Teknik förändras.
              <br />
              Ansvar gör det inte.
            </h2>
          </div>
        </div>
        <div className="values-grid">
          {values.map(({ icon: Icon, title, text }) => (
            <article key={title}>
              <Icon aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="booking-band">
        <div className="site-container">
          <div>
            <h2>Låt oss titta på bilen.</h2>
            <p>{BOOKING_EXPLANATION}</p>
          </div>
          <BookingButton className="site-button site-button-dark">
            {BOOKING_ACTION_LABEL}
            <ArrowRight aria-hidden="true" />
          </BookingButton>
        </div>
      </section>
    </main>
  );
}
