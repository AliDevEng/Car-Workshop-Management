import { ArrowUpRight, Clock3, Mail, MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import { stockholmDate, type PublicWorkshopInfo } from 'shared';
import { WhatsAppButton } from '@/components/public/whatsapp-button';
import { BrandMark } from '@/components/public/brand-mark';
import {
  formatOpeningHours,
  formatSpecialDays,
  getMapUrl,
  getTelephoneHref,
  getWorkshopPhones,
} from '@/lib/public/workshop';

export function SiteFooter({ info }: { readonly info: PublicWorkshopInfo }) {
  const address = `${info.workshop.address}, ${info.workshop.postalCode} ${info.workshop.city}`;
  const hours = formatOpeningHours(info.openingHours);
  const phones = getWorkshopPhones(info.workshop);
  const specialDays = formatSpecialDays(
    info.specialDays,
    stockholmDate(new Date()),
  );

  return (
    <footer className="workshop-footer bg-steel text-concrete-2">
      <div className="site-container pt-7 pb-4 sm:pt-9 sm:pb-5">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 border-b border-white/15 pb-6 sm:grid-cols-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
          <div className="sm:col-span-2 md:col-span-1">
            <Link
              href="/"
              className="inline-flex max-w-full items-center"
              aria-label={`${info.workshop.name}, startsida`}
            >
              <BrandMark surface="transparent" />
            </Link>
            <p className="mt-3 max-w-md text-lg leading-relaxed text-concrete/75">
              Din oberoende bilverkstad i {info.workshop.city}. Service,
              reparation och diagnostik.
            </p>
            <WhatsAppButton phone={info.workshop.phone} />
          </div>
          <div>
            <h2 className="font-sans text-sm font-bold">Hitta hit</h2>
            <address className="mt-3 grid not-italic text-concrete/75">
              <a
                className="footer-link"
                href={getMapUrl(info)}
                target="_blank"
                rel="noreferrer"
              >
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{address}</span>
                <ArrowUpRight aria-hidden="true" className="size-3.5" />
              </a>
              {phones.map((phone) => (
                <a
                  key={phone}
                  className="footer-link"
                  href={getTelephoneHref(phone)}
                >
                  <Phone aria-hidden="true" className="size-4" />
                  {phone}
                </a>
              ))}
              <a className="footer-link" href={`mailto:${info.workshop.email}`}>
                <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">
                  {info.workshop.email}
                </span>
              </a>
            </address>
          </div>
          <div>
            <h2 className="flex items-center gap-2 font-sans text-sm font-bold">
              <Clock3 aria-hidden="true" className="size-4" />
              Öppettider
            </h2>
            <dl className="mt-5 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm text-concrete/75">
              {hours.map((day) => (
                <div key={day.weekday} className="contents">
                  <dt>{day.weekday}</dt>
                  <dd className="tabular-nums">{day.hours}</dd>
                </div>
              ))}
            </dl>
            {specialDays.length === 0 ? null : (
              <>
                <h3 className="mt-5 font-sans text-sm font-bold">
                  Specialdagar
                </h3>
                <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm text-concrete/75">
                  {specialDays.map((day) => (
                    <div key={day.date} className="contents">
                      <dt className="min-w-0 wrap-anywhere">
                        {day.name}, {day.dateLabel}
                      </dt>
                      <dd className="whitespace-nowrap tabular-nums">
                        {day.hours}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1 pt-3 text-xs text-concrete/55 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {info.workshop.name} · Org.nr{' '}
            <span className="tabular-nums">{info.workshop.orgNumber}</span>
          </p>
          <nav
            aria-label="Sidfotsmeny"
            className="flex flex-wrap items-center gap-x-6"
          >
            <Link href="/tjanster">Tjänster</Link>
            <Link href="/om-oss">Om oss</Link>
            <Link href="/kontakt">Kontakt</Link>
            <Link
              className="inline-flex min-h-11 items-center py-3 underline underline-offset-4 hover:text-white"
              href="/integritetspolicy"
            >
              Integritetspolicy
            </Link>
            <Link
              className="inline-flex min-h-11 items-center py-3 text-concrete/55 hover:text-white"
              href="/admin/logga-in"
              rel="nofollow"
            >
              Personal
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
