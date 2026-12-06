import type { Metadata } from 'next';
import { Clock3, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import {
  formatOpeningHours,
  getMapUrl,
  getTelephoneHref,
  getWorkshopInfo,
  getWorkshopPhones,
  getWhatsAppUrl,
} from '@/lib/public/workshop';

export const metadata: Metadata = {
  title: 'Kontakt',
  description:
    'Kontakta M&R AUTOMOTIVE i Eslöv. Här hittar du telefon, WhatsApp, e-post, adress, karta och aktuella öppettider.',
  alternates: { canonical: '/kontakt' },
};

export default async function ContactPage() {
  const info = await getWorkshopInfo();
  const hours = formatOpeningHours(info.openingHours);
  const phones = getWorkshopPhones(info.workshop);

  return (
    <main id="main-content">
      <header className="site-container editorial-heading">
        <div>
          <p className="eyebrow">Kontakt</p>
          <h1 className="page-title max-w-5xl">
            Raka vägen <em>till verkstaden.</em>
          </h1>
        </div>
        <p className="page-lead">
          Ring om det är bråttom. Skicka en bokningsförfrågan när det passar. Du
          hittar oss enkelt i Eslöv, mitt i Skåne.
        </p>
      </header>
      <section className="site-container pb-12 sm:pb-16 lg:pb-24">
        <div className="contact-grid">
          <div className="contact-panel">
            <h2 className="type-display text-3xl font-bold sm:text-4xl">
              Prata med oss
            </h2>
            <div className="contact-items">
              <ContactItem icon={Phone} label="Telefon och WhatsApp">
                <div className="grid gap-3">
                  {phones.map((phone) => (
                    <div key={phone} className="grid justify-items-start gap-1">
                      <a
                        className="underline underline-offset-4"
                        href={getTelephoneHref(phone)}
                      >
                        {phone}
                      </a>
                      <a
                        className="inline-flex min-h-11 items-center gap-2 font-sans text-sm font-semibold text-white underline underline-offset-4"
                        href={getWhatsAppUrl(phone)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Skriv till ${phone} på WhatsApp`}
                      >
                        <MessageCircle aria-hidden="true" className="size-4" />
                        Skriv på WhatsApp
                      </a>
                    </div>
                  ))}
                </div>
              </ContactItem>
              <ContactItem icon={Mail} label="E-post">
                {/*
                 * Breaks after the "@" when the column is narrow, rather than
                 * `break-all` splitting it anywhere ("…solna.s / e" at 1280 px).
                 */}
                <a
                  className="wrap-anywhere underline underline-offset-4"
                  href={`mailto:${info.workshop.email}`}
                >
                  {withBreakAfterAt(info.workshop.email)}
                </a>
              </ContactItem>
              <ContactItem icon={MapPin} label="Besöksadress">
                <a
                  className="underline underline-offset-4"
                  href={getMapUrl(info)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {info.workshop.address}
                  <br />
                  {info.workshop.postalCode} {info.workshop.city}
                </a>
              </ContactItem>
            </div>
            <a
              href={getMapUrl(info)}
              target="_blank"
              rel="noreferrer"
              className="site-button site-button-hivis mt-12"
            >
              Öppna vägbeskrivning
            </a>
          </div>
          <div className="hours-panel">
            <h2 className="flex items-center gap-3 type-display text-3xl font-bold sm:text-4xl">
              <Clock3 aria-hidden="true" className="size-7 text-signal" />{' '}
              Öppettider
            </h2>
            <dl className="mt-10 grid grid-cols-[1fr_auto] gap-x-8 gap-y-0">
              {hours.map((day) => (
                <div key={day.weekday} className="contents">
                  <dt className="border-b border-steel/15 py-3">
                    {day.weekday}
                  </dt>
                  <dd className="border-b border-steel/15 py-3 font-sans font-semibold tabular-nums">
                    {day.hours}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-sm leading-relaxed text-steel/70">
              Behöver bilen lämnas före öppning? Ring oss så hittar vi en
              lösning.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

function ContactItem({
  icon: Icon,
  label,
  children,
}: {
  readonly icon: typeof Phone;
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4">
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-white" />
      <div className="min-w-0">
        <h3 className="font-sans text-sm font-semibold text-white/75">
          {label}
        </h3>
        <div className="mt-2 leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

/** An e-mail address that may wrap after its "@", and nowhere else first. */
function withBreakAfterAt(email: string): React.ReactNode {
  const at = email.indexOf('@');
  if (at === -1) {
    return email;
  }
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  );
}
