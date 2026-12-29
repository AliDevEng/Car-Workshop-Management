import { describe, expect, it } from 'vitest';
import { formatDateOnly } from '@/lib/format/date';
import {
  formatSpecialDays,
  getTelephoneHref,
  getWhatsAppUrl,
  specialOpeningHoursJsonLd,
  WHATSAPP_MESSAGE,
} from './workshop';

describe('public workshop contact links', () => {
  it('turns a displayed Swedish number into a callable telephone link', () => {
    expect(getTelephoneHref('+46 765 79 54 90')).toBe('tel:+46765795490');
  });

  it('opens the international WhatsApp number with the standard message', () => {
    const url = new URL(getWhatsAppUrl('+46 737 01 84 04'));

    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/46737018404');
    expect(url.searchParams.get('text')).toBe(WHATSAPP_MESSAGE);
  });
});

describe('numbers typed the Swedish way (§6.9)', () => {
  it('adds the country code, so WhatsApp can use the number', () => {
    expect(getTelephoneHref('070-123 45 67')).toBe('tel:+46701234567');
    expect(new URL(getWhatsAppUrl('070-123 45 67')).pathname).toBe(
      '/46701234567',
    );
  });
});

describe('special days shown to visitors (§6.9)', () => {
  const day = (date: string, name: string, opensAt: string | null = null) => ({
    date,
    name,
    opensAt,
    closesAt: opensAt === null ? null : '13:00',
  });

  it('lists only upcoming days, with their hours', () => {
    expect(
      formatSpecialDays(
        [day('2027-12-24', 'Julafton', '10:00'), day('2026-01-01', 'Gammal')],
        '2027-01-01',
      ),
    ).toEqual([
      {
        date: '2027-12-24',
        dateLabel: formatDateOnly('2027-12-24'),
        name: 'Julafton',
        hours: '10:00–13:00',
      },
    ]);
  });

  it('describes a closed day to search engines as closed all day', () => {
    expect(
      specialOpeningHoursJsonLd([day('2027-12-24', 'Julafton')], '2027-01-01'),
    ).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        validFrom: '2027-12-24',
        validThrough: '2027-12-24',
        opens: '00:00',
        closes: '00:00',
      },
    ]);
  });
});
