import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Handshake,
  MapPin,
  ReceiptText,
  ClipboardCheck,
} from 'lucide-react';
import { BookingButton } from '@/components/public/booking-provider';
import { ServiceCard } from '@/components/public/service-card';
import { WorkshopGallery } from '@/components/public/workshop-gallery';
import { services } from '@/lib/public/services';
import { getWorkshopInfo } from '@/lib/public/workshop';
import { BOOKING_ACTION_LABEL } from '@/lib/public/booking-copy';

const promises = [
  {
    icon: ReceiptText,
    title: 'Tydligt pris',
    text: 'Du godkänner innan vi börjar.',
  },
  {
    icon: ClipboardCheck,
    title: 'Dokumenterat arbete',
    text: 'Du ser vad vi gjort och varför.',
  },
  {
    icon: Handshake,
    title: 'Personlig kontakt',
    text: 'Vi följer din bil hela vägen.',
  },
];

export const metadata: Metadata = {
  title: 'Bilverkstad i Eslöv',
  description:
    'Bilservice, felsökning och avancerade reparationer i Eslöv. Skicka en bokningsförfrågan så hjälper vi dig att hitta en tid som passar.',
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  const { workshop } = await getWorkshopInfo();
  return (
    <main id="main-content">
      <WorkshopGallery>
        <p className="eyebrow hero-location">
          <MapPin aria-hidden="true" /> Oberoende bilverkstad i {workshop.city}
        </p>
        <h1 className="campaign-title">
          Din bil.{' '}
          <span>
            Vårt <em>hantverk.</em>
          </span>
        </h1>
        <p className="hero-intro">
          Bilservice, felsökning och reparation. Hos oss får du raka besked och
          vet vad jobbet kostar innan vi börjar.
        </p>
        <div className="action-row">
          <BookingButton className="site-button site-button-primary">
            {BOOKING_ACTION_LABEL}
            <ArrowUpRight aria-hidden="true" />
          </BookingButton>
          <Link className="hero-services-link" href="/tjanster">
            Våra tjänster <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </WorkshopGallery>
      <section className="promise-strip" aria-label="Våra löften">
        <div className="site-container promise-grid">
          {promises.map(({ icon: Icon, title, text }) => (
            <div key={title}>
              <Icon aria-hidden="true" />
              <div>
                <strong>{title}</strong>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="site-container catalogue">
        <div className="catalogue-heading">
          <div>
            <p className="eyebrow">Verkstadstjänster</p>
            <h2 className="section-title">Vad behöver din bil?</h2>
          </div>
          <Link href="/tjanster" className="text-action">
            Se alla tjänster <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
        <div className="service-grid">
          {services.slice(0, 3).map((service) => (
            <ServiceCard key={service.slug} service={service} />
          ))}
        </div>
      </section>
      <section className="story-grid">
        <div className="story-photo">
          <Image
            src="/images/workshop-team.png"
            alt="Två mekaniker arbetar tillsammans vid en bil"
            fill
            sizes="(max-width: 767px) 100vw, 52vw"
            className="object-cover"
          />
        </div>
        <div className="story-copy">
          <p className="eyebrow">Om verkstaden</p>
          <h2 className="section-title">
            Mät först.
            <br />
            Byt sedan.
          </h2>
          <p>
            En varningslampa säger sällan allt. Vi lyssnar på dig, undersöker
            bilen och visar vad vi hittat. Sedan bestämmer du hur vi går vidare.
          </p>
          <Link className="text-action" href="/om-oss">
            Lär känna verkstaden <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
