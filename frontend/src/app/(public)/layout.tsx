import type { ReactNode } from 'react';
import { stockholmDate } from 'shared';
import { SiteFooter } from '@/components/public/site-footer';
import { SiteHeader } from '@/components/public/site-header';
import { NavigationProgress } from '@/components/public/navigation-progress';
import { BookingProvider } from '@/components/public/booking-provider';
import {
  getTelephoneHref,
  getWorkshopPhones,
  serialiseJsonLd,
  specialOpeningHoursJsonLd,
} from '@/lib/public/workshop';
import { getWorkshopInfo } from '@/lib/public/workshop-info';

export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  const info = await getWorkshopInfo();
  const phones = getWorkshopPhones(info.workshop);
  const localBusiness = {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    name: info.workshop.name,
    url: 'https://mrautomotive.se',
    telephone: phones,
    email: info.workshop.email,
    image: 'https://mrautomotive.se/images/workshop-team.png',
    priceRange: '$$',
    address: {
      '@type': 'PostalAddress',
      streetAddress: info.workshop.address,
      postalCode: info.workshop.postalCode,
      addressLocality: info.workshop.city,
      addressCountry: 'SE',
    },
    openingHoursSpecification: info.openingHours
      .filter((day) => day.opensAt !== null && day.closesAt !== null)
      .map((day) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${day.weekday.toLowerCase()}`,
        opens: day.opensAt,
        closes: day.closesAt,
      })),
    specialOpeningHoursSpecification: specialOpeningHoursJsonLd(
      info.specialDays,
      stockholmDate(new Date()),
    ),
  };

  return (
    <BookingProvider
      workshopName={info.workshop.name}
      workshopPhone={info.workshop.phone}
      telephoneHref={getTelephoneHref(info.workshop.phone)}
    >
      <div className="public-scope flex min-h-screen flex-col [&>main]:flex-1">
        <NavigationProgress />
        <a href="#main-content" className="skip-link">
          Hoppa till innehållet
        </a>
        <SiteHeader
          name={info.workshop.name}
          phone={info.workshop.phone}
          phoneHref={getTelephoneHref(info.workshop.phone)}
        />
        {children}
        <SiteFooter info={info} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serialiseJsonLd(localBusiness) }}
        />
      </div>
    </BookingProvider>
  );
}
