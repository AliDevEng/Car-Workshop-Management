'use client';

import Image from 'next/image';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';

const photos = [
  {
    src: '/images/bmw-5-serie-2023.webp',
    alt: 'Röd BMW 5-serie från 2023 sedd snett framifrån i verkstaden',
    caption: 'I garaget',
  },
  {
    src: '/images/services/bilservice.jpg',
    alt: 'Mekaniker som utför oljeservice på en billyft',
    caption: 'Vid billyften',
  },
  {
    src: '/images/services/felsokning.jpg',
    alt: 'Diagnostik med surfplatta i verkstaden',
    caption: 'Under huven',
  },
] as const;

export function WorkshopGallery({
  children,
}: {
  readonly children: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const photo = photos[index] ?? photos[0];

  return (
    <section className="hero-section" aria-label="Bilverkstaden">
      <div className="hero-frame">
        <Image
          key={photo.src}
          src={photo.src}
          alt={photo.alt}
          fill
          sizes="100vw"
          loading="eager"
          fetchPriority={index === 0 ? 'high' : 'auto'}
          className="campaign-photo"
        />
      </div>
      <div className="site-container hero-content">{children}</div>
      <div className="site-container gallery-bar">
        <span className="gallery-caption" aria-live="polite" aria-atomic="true">
          <span className="gallery-counter">
            {String(index + 1).padStart(2, '0')} /{' '}
            {String(photos.length).padStart(2, '0')}
          </span>{' '}
          {photo.caption}
        </span>
        <div className="gallery-controls">
          <button
            type="button"
            aria-label="Föregående bild"
            onClick={() =>
              setIndex((n) => (n + photos.length - 1) % photos.length)
            }
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            aria-label="Nästa bild"
            onClick={() => setIndex((n) => (n + 1) % photos.length)}
          >
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
