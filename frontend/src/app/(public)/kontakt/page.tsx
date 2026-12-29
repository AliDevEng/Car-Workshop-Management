import type { Metadata } from 'next';
import { stockholmDate } from 'shared';
import { Clock3, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import {
  formatOpeningHours,
  formatSpecialDays,
  getMapUrl,
  getTelephoneHref,
  getWorkshopPhones,
  getWhatsAppUrl,
} from '@/lib/public/workshop';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export async function generateMetadata(): Promise<Metadata> {
  const { workshop } = await getWorkshopInfo();
  return {
    title: 'Kontakt',
    description: `Kontakta ${workshop.name} i ${workshop.city}. Här hittar du telefon, WhatsApp, e-post, adress, karta och aktuella öppettider.`,
    alternates: { canonical: '/kontakt' },
  };
}

export default async function ContactPage() {
  const info = await getWorkshopInfo();
  const hours = formatOpeningHours(info.openingHours);
  const phones = getWorkshopPhones(info.workshop);
  const specialDays = formatSpecialDays(
    info.specialDays,
    stockholmDate(new Date()),
  );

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
          hittar oss enkelt i {info.workshop.city}.
        </p>
      </header>
      <section className="site-container contact-content">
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
              className="site-button site-button-hivis mt-6"
            >
              Öppna vägbeskrivning
            </a>
          </div>
          <div className="hours-panel">
            <h2 className="flex items-center gap-3 type-display text-3xl font-bold sm:text-4xl">
              <Clock3 aria-hidden="true" className="size-7 text-signal" />{' '}
              Öppettider
            </h2>
            <dl className="mt-5 grid grid-cols-[1fr_auto] gap-x-8">
              {hours.map((day) => (
                <div key={day.weekday} className="contents">
                  <dt className="border-b border-steel/15 py-2">
                    {day.weekday}
                  </dt>
                  <dd className="border-b border-steel/15 py-2 font-sans font-semibold tabular-nums">
                    {day.hours}
                  </dd>
                </div>
              ))}
            </dl>
            {specialDays.length === 0 ? null : (
              <section aria-labelledby="special-days-heading" className="mt-6">
                <h3
                  id="special-days-heading"
                  className="font-sans text-sm font-bold"
                >
                  Specialdagar
                </h3>
                <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-8">
                  {specialDays.map((day) => (
                    <div key={day.date} className="contents">
                      <dt className="border-b border-steel/15 py-2">
                        {day.name}
                        <span className="block text-sm text-steel/70">
                          {day.dateLabel}
                        </span>
                      </dt>
                      <dd className="border-b border-steel/15 py-2 font-sans font-semibold whitespace-nowrap tabular-nums">
                        {day.hours}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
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
