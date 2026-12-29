import {
  DEFAULT_OPENING_HOURS,
  DEFAULT_WORKSHOP_DETAILS,
  normalisePhone,
  publicWorkshopInfoSchema,
  upcomingSpecialDays,
  WEEKDAY_LABELS,
  type OpeningHours,
  type PublicWorkshopInfo,
  type SpecialDays,
  type WorkshopDetails,
} from 'shared';
import { formatDateOnly } from '@/lib/format/date';

export const WHATSAPP_MESSAGE =
  'Hej! Jag har en fråga gällande service och reparation av bil.';

export const fallbackWorkshopInfo: PublicWorkshopInfo =
  publicWorkshopInfoSchema.parse({
    workshop: DEFAULT_WORKSHOP_DETAILS,
    openingHours: DEFAULT_OPENING_HOURS,
    specialDays: [],
  });

function formatHours(opensAt: string | null, closesAt: string | null): string {
  return opensAt === null || closesAt === null
    ? 'Stängt'
    : `${opensAt}–${closesAt}`;
}

export function formatOpeningHours(hours: OpeningHours) {
  return hours.map((day) => ({
    weekday: WEEKDAY_LABELS[day.weekday],
    hours: formatHours(day.opensAt, day.closesAt),
  }));
}

/** The upcoming special days, ready to print. `today` is a Swedish date. */
export function formatSpecialDays(days: SpecialDays, today: string) {
  return upcomingSpecialDays(days, today).map((day) => ({
    date: day.date,
    dateLabel: formatDateOnly(day.date),
    name: day.name,
    hours: formatHours(day.opensAt, day.closesAt),
  }));
}

/** schema.org writes "closed all day" as opening and closing at midnight. */
export function specialOpeningHoursJsonLd(days: SpecialDays, today: string) {
  return upcomingSpecialDays(days, today).map((day) => ({
    '@type': 'OpeningHoursSpecification',
    validFrom: day.date,
    validThrough: day.date,
    opens: day.opensAt ?? '00:00',
    closes: day.closesAt ?? '00:00',
  }));
}

export function getMapUrl(info: PublicWorkshopInfo): string {
  const address = `${info.workshop.address}, ${info.workshop.postalCode} ${info.workshop.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function getTelephoneHref(phone: string): string {
  return `tel:${normalisePhone(phone)}`;
}

export function getWorkshopPhones(
  workshop: WorkshopDetails,
): readonly string[] {
  return workshop.secondaryPhone === null
    ? [workshop.phone]
    : [workshop.phone, workshop.secondaryPhone];
}

export function getWhatsAppUrl(phone: string): string {
  const internationalNumber = normalisePhone(phone).replaceAll(/\D/g, '');
  return `https://wa.me/${internationalNumber}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;
}

export function serialiseJsonLd(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}
